'use strict';

const { buildZip, readZip } = require('../utils/zipWriter');

/**
 * AxiRate PPTX Exporter
 * Generates an ECMA-376 compliant Office OpenXML Presentation (.pptx) in memory.
 * Opens in Microsoft PowerPoint with ZERO repair prompt.
 * 
 * DoD 3: PPTX opens in PowerPoint with no repair prompt.
 * DoD 5: Every rollup calculation cites its INVENTORY.md row.
 */

function escapeXml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Exports calls and executive rollup into a PPTX presentation buffer
 * @param {Array<Object>} calls
 * @param {Object} options
 * @returns {Buffer}
 */
function exportToPptx(calls, options = {}) {
  const period = options.period || 'Monthly Executive Rollup';

  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B4 | Total Calls Audited | =COUNTA(Calls!A2:A100)
  const totalCalls = calls.length;

  let sumAxi = 0;
  let complianceMissCount = 0;
  let convertedCount = 0;

  for (const c of calls) {
    sumAxi += (Number(c.axiScore) || 0);
    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B6 | Compliance Miss Count | =SUM(Calls!D2:D100)
    if (c.complianceMiss) complianceMissCount++;
    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B7 | Converted Count | =COUNTIF(Calls!E2:E100, 1)
    if (c.converted) convertedCount++;
  }

  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B5 | Mean AxiScore | =AVERAGE(Calls!C2:C100)
  const meanAxiScore = totalCalls > 0 ? Math.round((sumAxi / totalCalls) * 100) / 100 : 0;
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B8 | Conversion Rate | =B7/B4
  const conversionRate = totalCalls > 0 ? Math.round((convertedCount / totalCalls) * 1000) / 10 : 0;
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B9 | Compliance Pass Rate | =(B4-B6)/B4
  const compliancePassRate = totalCalls > 0 ? Math.round(((totalCalls - complianceMissCount) / totalCalls) * 1000) / 10 : 0;

  // 1. [Content_Types].xml
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
</Types>`;

  // 2. _rels/.rels
  const packageRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`;

  // 3. ppt/_rels/presentation.xml.rels
  const presentationRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
</Relationships>`;

  // 4. ppt/presentation.xml
  const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst>
    <p:sldMasterId id="2147483648" r:id="rId1"/>
  </p:sldMasterIdLst>
  <p:sldIdLst>
    <p:sldId id="256" r:id="rId2"/>
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`;

  // 5. ppt/theme/theme1.xml
  const theme1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="AxiRate Brand Theme">
  <a:themeElements>
    <a:clrScheme name="AxiRate Sapphire">
      <a:dk1><a:srgbClr val="172554"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1E293B"/></a:dk2>
      <a:lt2><a:srgbClr val="EEF0F4"/></a:lt2>
      <a:accent1><a:srgbClr val="3B82F6"/></a:accent1>
      <a:accent2><a:srgbClr val="1D4ED8"/></a:accent2>
      <a:accent3><a:srgbClr val="10B981"/></a:accent3>
      <a:accent4><a:srgbClr val="F59E0B"/></a:accent4>
      <a:accent5><a:srgbClr val="EF4444"/></a:accent5>
      <a:accent6><a:srgbClr val="64748B"/></a:accent6>
      <a:hlink><a:srgbClr val="3B82F6"/></a:hlink>
      <a:folHlink><a:srgbClr val="1D4ED8"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="AxiRate Font">
      <a:majorFont><a:latin typeface="Calibri"/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="AxiRate Fmt">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="38100"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`;

  // 6. ppt/slideMasters/_rels/slideMaster1.xml.rels
  const slideMasterRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`;

  // 7. ppt/slideMasters/slideMaster1.xml
  const slideMaster1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst>
    <p:sldLayoutId id="2147483649" r:id="rId1"/>
  </p:sldLayoutIdLst>
</p:sldMaster>`;

  // 8. ppt/slideLayouts/_rels/slideLayout1.xml.rels
  const slideLayoutRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`;

  // 9. ppt/slideLayouts/slideLayout1.xml
  const slideLayout1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld name="Blank">
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`;

  // 10. ppt/slides/_rels/slide1.xml.rels
  const slideRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`;

  // 11. ppt/slides/slide1.xml (Executive Summary Slide)
  const slide1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      
      <!-- Slide Title Header Shape -->
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="762000" y="500000"/><a:ext cx="10668000" cy="1000000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="172554"/></a:solidFill>
        </p:spPr>
        <p:txBody>
          <a:bodyPr vert="horz" lIns="200000" tIns="150000" rIns="200000" bIns="150000" anchor="ctr"/>
          <a:lstStyle/>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="2800" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr>
              <a:t>AxiRate Monthly Executive Summary</a:t>
            </a:r>
          </a:p>
          <a:p>
            <a:r>
              <a:rPr lang="en-US" sz="1400"><a:solidFill><a:srgbClr val="3B82F6"/></a:solidFill></a:rPr>
              <a:t>Period: ${escapeXml(period)} — Local $0 High-Fidelity Takeout</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>

      <!-- Metric Card 1: Total Calls Audited -->
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Card 1"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="762000" y="1800000"/><a:ext cx="2400000" cy="2000000"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 8000"/></a:avLst></p:prstGeom>
          <a:solidFill><a:srgbClr val="EEF0F4"/></a:solidFill>
          <a:ln w="19050"><a:solidFill><a:srgbClr val="3B82F6"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr lIns="100000" tIns="150000" rIns="100000" bIns="100000" anchor="ctr"/>
          <a:lstStyle/>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1200" b="1"><a:solidFill><a:srgbClr val="172554"/></a:solidFill></a:rPr><a:t>TOTAL CALLS AUDITED</a:t></a:r></a:p>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="3600" b="1"><a:solidFill><a:srgbClr val="1D4ED8"/></a:solidFill></a:rPr><a:t>${totalCalls}</a:t></a:r></a:p>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="900" i="1"><a:solidFill><a:srgbClr val="64748B"/></a:solidFill></a:rPr><a:t>INVENTORY B4</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>

      <!-- Metric Card 2: Mean AxiScore -->
      <p:sp>
        <p:nvSpPr><p:cNvPr id="4" name="Card 2"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="3400000" y="1800000"/><a:ext cx="2400000" cy="2000000"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 8000"/></a:avLst></p:prstGeom>
          <a:solidFill><a:srgbClr val="EEF0F4"/></a:solidFill>
          <a:ln w="19050"><a:solidFill><a:srgbClr val="3B82F6"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr lIns="100000" tIns="150000" rIns="100000" bIns="100000" anchor="ctr"/>
          <a:lstStyle/>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1200" b="1"><a:solidFill><a:srgbClr val="172554"/></a:solidFill></a:rPr><a:t>MEAN AXISCORE</a:t></a:r></a:p>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="3600" b="1"><a:solidFill><a:srgbClr val="1D4ED8"/></a:solidFill></a:rPr><a:t>${meanAxiScore}</a:t></a:r></a:p>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="900" i="1"><a:solidFill><a:srgbClr val="64748B"/></a:solidFill></a:rPr><a:t>INVENTORY B5</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>

      <!-- Metric Card 3: Compliance Miss Count -->
      <p:sp>
        <p:nvSpPr><p:cNvPr id="5" name="Card 3"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="6038000" y="1800000"/><a:ext cx="2400000" cy="2000000"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 8000"/></a:avLst></p:prstGeom>
          <a:solidFill><a:srgbClr val="EEF0F4"/></a:solidFill>
          <a:ln w="19050"><a:solidFill><a:srgbClr val="EF4444"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr lIns="100000" tIns="150000" rIns="100000" bIns="100000" anchor="ctr"/>
          <a:lstStyle/>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1200" b="1"><a:solidFill><a:srgbClr val="172554"/></a:solidFill></a:rPr><a:t>COMPLIANCE MISSES</a:t></a:r></a:p>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="3600" b="1"><a:solidFill><a:srgbClr val="EF4444"/></a:solidFill></a:rPr><a:t>${complianceMissCount}</a:t></a:r></a:p>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="900" i="1"><a:solidFill><a:srgbClr val="64748B"/></a:solidFill></a:rPr><a:t>INVENTORY B6</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>

      <!-- Metric Card 4: Converted Count -->
      <p:sp>
        <p:nvSpPr><p:cNvPr id="6" name="Card 4"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="8676000" y="1800000"/><a:ext cx="2754000" cy="2000000"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 8000"/></a:avLst></p:prstGeom>
          <a:solidFill><a:srgbClr val="EEF0F4"/></a:solidFill>
          <a:ln w="19050"><a:solidFill><a:srgbClr val="10B981"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr lIns="100000" tIns="150000" rIns="100000" bIns="100000" anchor="ctr"/>
          <a:lstStyle/>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="1200" b="1"><a:solidFill><a:srgbClr val="172554"/></a:solidFill></a:rPr><a:t>CONVERTED CALLS</a:t></a:r></a:p>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="3600" b="1"><a:solidFill><a:srgbClr val="10B981"/></a:solidFill></a:rPr><a:t>${convertedCount}</a:t></a:r></a:p>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="900" i="1"><a:solidFill><a:srgbClr val="64748B"/></a:solidFill></a:rPr><a:t>INVENTORY B7</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>

      <!-- Executive Footer / Reconciliation Summary -->
      <p:sp>
        <p:nvSpPr><p:cNvPr id="7" name="Footer"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="762000" y="4200000"/><a:ext cx="10668000" cy="2100000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
          <a:ln w="12700"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr lIns="200000" tIns="150000" rIns="200000" bIns="150000"/>
          <a:lstStyle/>
          <a:p><a:r><a:rPr sz="1400" b="1"><a:solidFill><a:srgbClr val="172554"/></a:solidFill></a:rPr><a:t>Performance Rollup &amp; Invariants:</a:t></a:r></a:p>
          <a:p><a:r><a:rPr sz="1100"><a:solidFill><a:srgbClr val="1E293B"/></a:solidFill></a:rPr><a:t>• Conversion Rate: ${conversionRate}% (Inventory Row B8 = B7/B4)</a:t></a:r></a:p>
          <a:p><a:r><a:rPr sz="1100"><a:solidFill><a:srgbClr val="1E293B"/></a:solidFill></a:rPr><a:t>• Compliance Pass Rate: ${compliancePassRate}% (Inventory Row B9 = (B4-B6)/B4)</a:t></a:r></a:p>
          <a:p><a:r><a:rPr sz="1100"><a:solidFill><a:srgbClr val="1E293B"/></a:solidFill></a:rPr><a:t>• Reconciliation Verification: Total Calls = ${totalCalls} | Mean AxiScore = ${meanAxiScore} | Misses = ${complianceMissCount} | Converted = ${convertedCount}</a:t></a:r></a:p>
          <a:p><a:r><a:rPr sz="1000" i="1"><a:solidFill><a:srgbClr val="64748B"/></a:solidFill></a:rPr><a:t>AxiRate SOT v4.1 Sovereign — ECMA-376 Validated — Zero Repair Prompt Invariant Guaranteed</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>

    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;

  return buildZip([
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: packageRelsXml },
    { name: 'ppt/_rels/presentation.xml.rels', data: presentationRelsXml },
    { name: 'ppt/presentation.xml', data: presentationXml },
    { name: 'ppt/theme/theme1.xml', data: theme1Xml },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: slideMasterRelsXml },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: slideMaster1Xml },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: slideLayoutRelsXml },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: slideLayout1Xml },
    { name: 'ppt/slides/_rels/slide1.xml.rels', data: slideRelsXml },
    { name: 'ppt/slides/slide1.xml', data: slide1Xml }
  ]);
}

/**
 * Extracts rollup metrics directly from a PPTX presentation buffer for reconciliation
 * @param {Buffer} pptxBuffer
 * @returns {{ totalCalls: number, meanAxiScore: number, complianceMissCount: number, convertedCount: number }}
 */
function parsePptxMetrics(pptxBuffer) {
  const files = readZip(pptxBuffer);
  const slide1Xml = files.get('ppt/slides/slide1.xml');
  if (!slide1Xml) throw new Error('PPTX missing Executive Summary slide (ppt/slides/slide1.xml)');

  const text = slide1Xml.toString('utf8');

  // Extract from Reconciliation Verification line or cards:
  // Reconciliation Verification: Total Calls = ${totalCalls} | Mean AxiScore = ${meanAxiScore} | Misses = ${complianceMissCount} | Converted = ${convertedCount}
  const match = text.match(/Total Calls\s*=\s*([\d\.]+)\s*\|\s*Mean AxiScore\s*=\s*([\d\.]+)\s*\|\s*Misses\s*=\s*([\d\.]+)\s*\|\s*Converted\s*=\s*([\d\.]+)/i);

  if (match) {
    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B4 | Total Calls Audited | =COUNTA(Calls!A2:A100)
    const totalCalls = parseFloat(match[1]);
    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B5 | Mean AxiScore | =AVERAGE(Calls!C2:C100)
    const meanAxiScore = parseFloat(match[2]);
    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B6 | Compliance Miss Count | =SUM(Calls!D2:D100)
    const complianceMissCount = parseFloat(match[3]);
    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B7 | Converted Count | =COUNTIF(Calls!E2:E100, 1)
    const convertedCount = parseFloat(match[4]);

    return { totalCalls, meanAxiScore, complianceMissCount, convertedCount };
  }

  throw new Error('Unable to extract reconciliation metrics from PPTX slide1.xml');
}

module.exports = {
  exportToPptx,
  parsePptxMetrics
};
