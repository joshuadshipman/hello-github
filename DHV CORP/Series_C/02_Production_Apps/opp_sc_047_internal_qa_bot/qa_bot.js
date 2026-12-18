'use strict';

/**
 * OPP-SC-047 — Series C Internal AI Q&A Bot (Light)
 * Fast, self-contained semantic retrieval and synthesis engine for company knowledge.
 * Inspired by Almanac (YC S26) "AI that knows your company".
 */

class InternalQABot {
  constructor(documents = [], options = {}) {
    this.documents = [];
    this.options = Object.assign({
      similarityThreshold: 0.15,
      maxSources: 3,
      categoryBoost: 1.2
    }, options);

    if (Array.isArray(documents)) {
      for (const doc of documents) {
        this.addDocument(doc);
      }
    }
  }

  /**
   * Tokenizes text into lowercase normalized words, eliminating punctuation and short stopwords.
   */
  tokenize(text) {
    if (!text || typeof text !== 'string') return [];
    const stopwords = new Set([
      'a', 'an', 'the', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'in', 'on', 'at',
      'to', 'for', 'with', 'by', 'about', 'against', 'between', 'into', 'through', 'during',
      'before', 'after', 'above', 'below', 'from', 'up', 'down', 'of', 'off', 'over', 'under',
      'again', 'further', 'then', 'once', 'here', 'there', 'when', 'where', 'why', 'how',
      'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no',
      'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 's', 't', 'can', 'will',
      'just', 'don', 'should', 'now', 'what', 'who', 'does', 'do', 'did', 'have', 'has', 'had'
    ]);
    return text
      .toLowerCase()
      .replace(/[^a-z0-9_\-\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 1 && !stopwords.has(w));
  }

  /**
   * Calculates term frequencies for a token array.
   */
  getTermFreq(tokens) {
    const tf = {};
    for (const t of tokens) {
      tf[t] = (tf[t] || 0) + 1;
    }
    return tf;
  }

  /**
   * Ingests a new document into the internal knowledge corpus.
   */
  addDocument(doc) {
    if (!doc || !doc.id || !doc.title || !doc.content) {
      throw new Error('Document must contain id, title, and content');
    }
    const fullText = `${doc.title} ${doc.summary || ''} ${doc.content} ${(doc.tags || []).join(' ')}`;
    const tokens = this.tokenize(fullText);
    const tf = this.getTermFreq(tokens);

    const indexedDoc = {
      id: doc.id,
      title: doc.title,
      category: doc.category || 'general',
      tags: doc.tags || [],
      summary: doc.summary || '',
      content: doc.content,
      metadata: doc.metadata || {},
      tokenCount: tokens.length,
      tf
    };

    // Replace if exists, or append
    const existingIdx = this.documents.findIndex(d => d.id === doc.id);
    if (existingIdx >= 0) {
      this.documents[existingIdx] = indexedDoc;
    } else {
      this.documents.push(indexedDoc);
    }
    return indexedDoc;
  }

  /**
   * Retrieves matching documents ranked by BM25-like TF-IDF relevance score.
   */
  search(query, filter = {}) {
    if (!query || typeof query !== 'string') {
      return { ok: false, error: 'Query must be a non-empty string', matches: [] };
    }
    const queryTokens = this.tokenize(query);
    if (queryTokens.length === 0) {
      return { ok: false, error: 'Query contains no searchable terms', matches: [] };
    }

    const nDocs = this.documents.length;
    if (nDocs === 0) {
      return { ok: true, query, totalMatched: 0, matches: [] };
    }

    // Calculate document frequency (DF) for each query token
    const df = {};
    for (const token of queryTokens) {
      df[token] = 0;
      for (const doc of this.documents) {
        if (doc.tf[token]) {
          df[token]++;
        }
      }
    }

    const scored = [];
    for (const doc of this.documents) {
      // Category filter check
      if (filter.category && doc.category !== filter.category) continue;

      let score = 0;
      const matchedTokens = [];

      for (const token of queryTokens) {
        if (doc.tf[token]) {
          matchedTokens.push(token);
          // Inverse document frequency with smoothing
          const idf = Math.log(1 + (nDocs - df[token] + 0.5) / (df[token] + 0.5));
          // Normalized term frequency
          const tfVal = (doc.tf[token] / (doc.tokenCount || 1));
          score += idf * tfVal * 10;
        }
      }

      // Title exact keyword bonus
      const titleTokens = this.tokenize(doc.title);
      for (const token of queryTokens) {
        if (titleTokens.includes(token)) {
          score += 2.0;
        }
      }

      // Tag bonus
      for (const tag of doc.tags) {
        if (queryTokens.includes(tag.toLowerCase())) {
          score += 1.5;
        }
      }

      if (score >= this.options.similarityThreshold) {
        scored.push({
          id: doc.id,
          title: doc.title,
          category: doc.category,
          score: Math.round(score * 1000) / 1000,
          matchedTokens,
          summary: doc.summary,
          content: doc.content,
          metadata: doc.metadata
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const matches = scored.slice(0, filter.limit || this.options.maxSources);

    return {
      ok: true,
      query,
      totalMatched: scored.length,
      matches
    };
  }

  /**
   * Synthesizes an answer grounded strictly in verified company knowledge sources.
   */
  ask(question, filter = {}) {
    const searchRes = this.search(question, filter);
    if (!searchRes.ok) {
      return {
        ok: false,
        question,
        answer: 'Unable to process query: ' + searchRes.error,
        confidence: 0,
        sources: []
      };
    }

    if (searchRes.matches.length === 0) {
      return {
        ok: true,
        question,
        found: false,
        answer: `I could not find verified company documentation addressing "${question}". Please check with operations or verify the topic is indexed in the knowledge base.`,
        confidence: 0.0,
        sources: []
      };
    }

    const topMatch = searchRes.matches[0];
    const topScore = topMatch.score;

    // Confidence heuristic based on top score and source concentration
    const confidence = Math.min(1.0, Math.round((topScore / (topScore + 2.0)) * 100) / 100);

    // Synthesize structured answer response
    const sources = searchRes.matches.map(m => ({
      id: m.id,
      title: m.title,
      category: m.category,
      relevanceScore: m.score,
      author: m.metadata ? m.metadata.author : 'Unknown',
      updatedAt: m.metadata ? m.metadata.updatedAt : null
    }));

    // Compose factual summary from top sources
    const primarySnippet = topMatch.summary || topMatch.content.slice(0, 250);
    const answer = `Based on ${topMatch.title} (${topMatch.id}):\n${topMatch.content}\n\n[Source: ${topMatch.title} | Confidence: ${Math.round(confidence * 100)}%]`;

    return {
      ok: true,
      question,
      found: true,
      confidence,
      answer,
      primarySnippet,
      sources
    };
  }

  /**
   * Generates a structured topic digest of indexed company capabilities.
   */
  digest() {
    const categories = {};
    for (const doc of this.documents) {
      if (!categories[doc.category]) {
        categories[doc.category] = { count: 0, docs: [] };
      }
      categories[doc.category].count++;
      categories[doc.category].docs.push({
        id: doc.id,
        title: doc.title,
        tags: doc.tags
      });
    }

    return {
      ok: true,
      totalDocuments: this.documents.length,
      categories
    };
  }
}

module.exports = { InternalQABot };
