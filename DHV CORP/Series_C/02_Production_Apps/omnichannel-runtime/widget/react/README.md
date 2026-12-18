# AgentAngel Chat Widget — React Adapter

Optional React component adapter for integrating the AgentAngel Omnichannel Chat Widget into React, Next.js, and Single Page Applications.

## Overview

`AgentAngelChat` wraps the zero-dependency vanilla chat widget (`aa_chat_widget.js`) in a standard React component lifecycle. It mounts the widget when the component mounts and cleans up all DOM nodes, Shadow DOM roots, script tags, and global state on unmount.

## Installation and Setup

Copy `AgentAngelChat.jsx` into your project components directory, or import it directly from the widget distribution:

```jsx
import { AgentAngelChat } from './AgentAngelChat';
```

Ensure the vanilla widget script (`aa_chat_widget.js`) is served from your public assets directory (default: `/widget/aa_chat_widget.js`).

## Usage

### Basic Usage

```jsx
import React from 'react';
import { AgentAngelChat } from './AgentAngelChat';

export function App() {
  return (
    <div className="app-container">
      <main>
        <h1>Customer Support Portal</h1>
      </main>

      <AgentAngelChat
        tenant="tenant_alpha_1"
        apiBase="/api/omnichannel"
        locale="en"
      />
    </div>
  );
}
```

### Custom Tenant Theme

```jsx
import React from 'react';
import { AgentAngelChat } from './AgentAngelChat';

const customTheme = {
  background: '#F8FAFC',
  panel: '#FFFFFF',
  ink: '#0F172A',
  primary: '#2563EB',
  navy: '#1E293B'
};

export function SupportPage() {
  return (
    <AgentAngelChat
      tenant="tenant_acme"
      apiBase="/api/omnichannel"
      locale="es"
      theme={customTheme}
    />
  );
}
```

## Props Reference

| Prop | Type | Default | Description |
|---|---|---|---|
| `tenant` | `string` | `'default'` | Tenant identifier for multi-tenant isolation and routing. |
| `apiBase` | `string` | `''` | Base URL for omnichannel runtime endpoints (`/chat/sessions`, `/chat/stream`). |
| `locale` | `string` | `'en'` | UI locale code (`'en'` or `'es'`). |
| `theme` | `object` \| `null` | `null` | Optional theme object with `#RRGGBB` hex color tokens. |
| `scriptSrc` | `string` | `'/widget/aa_chat_widget.js'` | Path to the vanilla widget script. |
| `className` | `string` | `'aa-chat-react-container'` | CSS class applied to the mounting container div. |

## Lifecycle and Unmount Cleanup

When the component is unmounted (e.g. page navigation or route transition):
1. Injected `<script>` tags associated with this widget instance are removed from the document.
2. The Shadow DOM root host element (`#agentangel-chat-widget-root`) is removed from the DOM.
3. The global registration flag (`window.__AgentAngelChatWidgetLoaded`) is cleared.

This prevents memory leaks, duplicate widget launchers, and dangling network connections.
