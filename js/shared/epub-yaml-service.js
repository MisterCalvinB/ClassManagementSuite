/**
 * Class Management Tools — Shared EPUB & Distant Reading YAML Service
 * Zero-dependency helper for:
 *  - Reading & writing EPUB/ZIP archives (native CompressionStream / DecompressionStream)
 *  - Extracting EPUB structure, metadata, and clean spine section text
 *  - Deterministic YAML serialization & parsing (cmt-distant-reading/v1)
 *  - Injecting / detecting / reading cmt-distant-reading.yaml inside .epub files
 *    (registered in OPF <manifest> only; intentionally omitted from <spine>).
 */
(function (root) {
  'use strict';

  var YAML_FILENAME = 'cmt-distant-reading.yaml';
  var SCHEMA_VERSION = 'cmt-distant-reading/v1';
  var MANIFEST_ITEM_ID = 'cmt_distant_reading';
  var YAML_MEDIA_TYPE = 'application/yaml';

  var CRC32_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c;
    }
    return t;
  })();

  function crc32(bytes) {
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ bytes[i]) & 0xff];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function msToDosDateTime(ms) {
    var d = new Date(Number(ms) || Date.now());
    var year = d.getFullYear();
    if (year < 1980) year = 1980;
    if (year > 2107) year = 2107;
    var dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
    var dosDate = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { dosTime: dosTime, dosDate: dosDate };
  }

  async function decompressDeflateRaw(compressed) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('DecompressionStream is not available in this runtime.');
    }
    var ds = new DecompressionStream('deflate-raw');
    var writer = ds.writable.getWriter();
    writer.write(compressed);
    writer.close();
    var resp = new Response(ds.readable);
    var ab = await resp.arrayBuffer();
    return new Uint8Array(ab);
  }

  async function compressDeflateRaw(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    var cs = new CompressionStream('deflate-raw');
    var writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    var resp = new Response(cs.readable);
    var ab = await resp.arrayBuffer();
    return new Uint8Array(ab);
  }

  // ── ZIP Reader / Writer ───────────────────────────────────────────────────
  function parseZipEntries(arrayBuffer) {
    var bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    var buf = bytes.buffer;
    var baseOffset = bytes.byteOffset;
    var view = new DataView(buf, baseOffset, bytes.byteLength);
    var eocdOffset = -1;
    var minOffset = Math.max(0, bytes.length - 65557);
    for (var i = bytes.length - 22; i >= minOffset; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) throw new Error('Invalid EPUB/ZIP archive.');

    var cdSize = view.getUint32(eocdOffset + 12, true);
    var cdOffset = view.getUint32(eocdOffset + 16, true);
    var entries = {};
    var order = [];
    var decoder = new TextDecoder('utf-8');
    var pos = cdOffset;
    var end = cdOffset + cdSize;

    while (pos < end && pos + 46 <= bytes.length) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      var method = view.getUint16(pos + 10, true);
      var compSize = view.getUint32(pos + 20, true);
      var nameLen = view.getUint16(pos + 28, true);
      var extraLen = view.getUint16(pos + 30, true);
      var commentLen = view.getUint16(pos + 32, true);
      var localHeaderOffset = view.getUint32(pos + 42, true);
      var name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      var entry = {
        name: name,
        method: method,
        compSize: compSize,
        localHeaderOffset: localHeaderOffset
      };
      entries[name] = entry;
      order.push(name);
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return { bytes: bytes, view: view, entries: entries, order: order };
  }

  async function readZipEntryBytes(zip, entry) {
    var lh = entry.localHeaderOffset;
    if (zip.view.getUint32(lh, true) !== 0x04034b50) {
      throw new Error('Invalid local file header in EPUB.');
    }
    var nameLen = zip.view.getUint16(lh + 26, true);
    var extraLen = zip.view.getUint16(lh + 28, true);
    var dataStart = lh + 30 + nameLen + extraLen;
    var compressed = zip.bytes.subarray(dataStart, dataStart + entry.compSize);
    if (entry.method === 0) return compressed.slice();
    if (entry.method === 8) return await decompressDeflateRaw(compressed);
    throw new Error('Unsupported EPUB compression method: ' + entry.method);
  }

  async function readZipEntryText(zip, entry) {
    var outBytes = await readZipEntryBytes(zip, entry);
    return new TextDecoder('utf-8').decode(outBytes);
  }

  async function buildZipBytes(entries) {
    var encoder = new TextEncoder();
    var localParts = [];
    var centralParts = [];
    var offset = 0;
    var dos = msToDosDateTime(Date.now());

    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var nameBytes = encoder.encode(entry.name);
      var raw = entry.data instanceof Uint8Array ? entry.data : encoder.encode(String(entry.data || ''));
      var method = 0;
      var payload = raw;

      if (!entry.store && raw.length > 0) {
        var compressed = await compressDeflateRaw(raw);
        if (compressed && compressed.length < raw.length) {
          method = 8;
          payload = compressed;
        }
      }

      var crc = crc32(raw);

      var local = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, method, true);
      lv.setUint16(10, dos.dosTime, true);
      lv.setUint16(12, dos.dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, payload.length, true);
      lv.setUint32(22, raw.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      localParts.push(local, payload);

      var central = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, method, true);
      cv.setUint16(12, dos.dosTime, true);
      cv.setUint16(14, dos.dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, payload.length, true);
      cv.setUint32(24, raw.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);
      centralParts.push(central);
      offset += local.length + payload.length;
    }

    var cdSize = centralParts.reduce(function (sum, p) { return sum + p.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var out = new Uint8Array(offset + cdSize + eocd.length);
    var cursor = 0;
    for (var l = 0; l < localParts.length; l++) {
      out.set(localParts[l], cursor);
      cursor += localParts[l].length;
    }
    for (var c = 0; c < centralParts.length; c++) {
      out.set(centralParts[c], cursor);
      cursor += centralParts[c].length;
    }
    out.set(eocd, cursor);
    return out;
  }

  async function buildZipBlob(entries) {
    var out = await buildZipBytes(entries);
    return new Blob([out], { type: 'application/epub+zip' });
  }

  function resolveZipPath(baseDir, relPath) {
    var cleanRel = String(relPath || '').split('#')[0].split('?')[0];
    try { cleanRel = decodeURIComponent(cleanRel); } catch (_) {}
    if (!baseDir) return cleanRel.replace(/^\/+/, '');
    var combined = baseDir.replace(/\/+$/, '') + '/' + cleanRel;
    var parts = combined.split('/');
    var stack = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p || p === '.') continue;
      if (p === '..') stack.pop();
      else stack.push(p);
    }
    return stack.join('/');
  }

  function findEntry(entries, targetPath) {
    if (!targetPath) return null;
    if (entries[targetPath]) return entries[targetPath];
    var clean = targetPath.replace(/^\/+/, '');
    if (entries[clean]) return entries[clean];
    var lower = clean.toLowerCase();
    var keys = Object.keys(entries);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === lower) return entries[keys[i]];
    }
    return null;
  }

  function findOpfPathFromContainerXml(containerXml) {
    var m = String(containerXml || '').match(/full-path\s*=\s*["']([^"']+)["']/i);
    return m ? m[1].trim() : '';
  }

  // ── Deterministic YAML Codec ──────────────────────────────────────────────
  var YAML_RESERVED_RE = /^(?:true|false|null|yes|no|on|off|~|\.inf|-\.inf|\.nan)$/i;
  var YAML_NUM_RE = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;
  var YAML_SPECIAL_START_RE = /^[\s\-?:,\[\]{}#&*!|>'"%@`]/;

  function formatYamlScalar(value) {
    if (value === null || value === undefined) return 'null';
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return 'null';
      return String(value);
    }
    var s = String(value);
    if (s === '') return '""';
    var needsQuote = (
      s.indexOf('\n') !== -1 ||
      s.indexOf('\r') !== -1 ||
      s.indexOf('\t') !== -1 ||
      s.indexOf(': ') !== -1 ||
      /:$/.test(s) ||
      s.indexOf(' #') !== -1 ||
      s.indexOf('"') !== -1 ||
      /\s$/.test(s) ||
      YAML_SPECIAL_START_RE.test(s) ||
      YAML_RESERVED_RE.test(s) ||
      YAML_NUM_RE.test(s)
    );
    if (!needsQuote) return s;
    return '"' + s
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t') + '"';
  }

  function serializeYamlValue(val, indent) {
    var pad = '  '.repeat(indent);
    if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'number' || typeof val === 'string') {
      return formatYamlScalar(val);
    }
    if (Array.isArray(val)) {
      if (val.length === 0) return '[]';
      var arrLines = [];
      for (var i = 0; i < val.length; i++) {
        var item = val[i];
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          var keys = Object.keys(item).filter(function (k) { return item[k] !== undefined; });
          if (keys.length === 0) {
            arrLines.push(pad + '- {}');
          } else {
            var firstKey = keys[0];
            var firstVal = item[firstKey];
            var firstKeyStr = formatYamlScalar(firstKey);
            if (firstVal !== null && typeof firstVal === 'object' && !(Array.isArray(firstVal) && firstVal.length === 0) && !(!Array.isArray(firstVal) && Object.keys(firstVal).length === 0)) {
              arrLines.push(pad + '- ' + firstKeyStr + ':\n' + serializeYamlValue(firstVal, indent + 2));
            } else {
              arrLines.push(pad + '- ' + firstKeyStr + ': ' + serializeYamlValue(firstVal, indent + 2));
            }
            for (var k = 1; k < keys.length; k++) {
              var key = keys[k];
              var v = item[key];
              var ks = formatYamlScalar(key);
              if (v !== null && typeof v === 'object' && !(Array.isArray(v) && v.length === 0) && !(!Array.isArray(v) && Object.keys(v).length === 0)) {
                arrLines.push(pad + '  ' + ks + ':\n' + serializeYamlValue(v, indent + 2));
              } else {
                arrLines.push(pad + '  ' + ks + ': ' + serializeYamlValue(v, indent + 2));
              }
            }
          }
        } else if (Array.isArray(item) && item.length > 0) {
          arrLines.push(pad + '-\n' + serializeYamlValue(item, indent + 1));
        } else {
          arrLines.push(pad + '- ' + formatYamlScalar(item));
        }
      }
      return arrLines.join('\n');
    }
    var objKeys = Object.keys(val).filter(function (k) { return val[k] !== undefined; });
    if (objKeys.length === 0) return '{}';
    var objLines = [];
    for (var j = 0; j < objKeys.length; j++) {
      var ok = objKeys[j];
      var ov = val[ok];
      var oks = formatYamlScalar(ok);
      var isNonEmptyContainer = ov !== null && typeof ov === 'object' && (
        Array.isArray(ov) ? ov.length > 0 : Object.keys(ov).filter(function (x) { return ov[x] !== undefined; }).length > 0
      );
      if (isNonEmptyContainer) {
        objLines.push(pad + oks + ':\n' + serializeYamlValue(ov, indent + 1));
      } else {
        objLines.push(pad + oks + ': ' + serializeYamlValue(ov, indent + 1));
      }
    }
    return objLines.join('\n');
  }

  function toYaml(value) {
    return serializeYamlValue(value, 0) + '\n';
  }

  function unquoteDouble(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '\\' && i + 1 < s.length) {
        var nx = s[++i];
        if (nx === 'n') out += '\n';
        else if (nx === 'r') out += '\r';
        else if (nx === 't') out += '\t';
        else if (nx === '"') out += '"';
        else if (nx === '\\') out += '\\';
        else if (nx === 'u' && i + 4 < s.length) {
          var hex = s.slice(i + 1, i + 5);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            out += String.fromCharCode(parseInt(hex, 16));
            i += 4;
          } else {
            out += 'u';
          }
        } else {
          out += nx;
        }
      } else {
        out += ch;
      }
    }
    return out;
  }

  function parseYamlScalar(raw) {
    var t = String(raw || '').trim();
    if (t === '') return '';
    if (t === '[]') return [];
    if (t === '{}') return {};
    if (t[0] === '"' && t[t.length - 1] === '"' && t.length >= 2) {
      return unquoteDouble(t.slice(1, -1));
    }
    if (t[0] === "'" && t[t.length - 1] === "'" && t.length >= 2) {
      return t.slice(1, -1).replace(/''/g, "'");
    }
    if (t === 'null' || t === '~') return null;
    if (t === 'true') return true;
    if (t === 'false') return false;
    if (YAML_NUM_RE.test(t)) return Number(t);
    return t;
  }

  function splitYamlKeyValue(content) {
    var inDouble = false;
    var inSingle = false;
    for (var i = 0; i < content.length; i++) {
      var ch = content[i];
      if (ch === '\\' && inDouble) { i++; continue; }
      if (ch === '"' && !inSingle) { inDouble = !inDouble; continue; }
      if (ch === "'" && !inDouble) { inSingle = !inSingle; continue; }
      if (!inDouble && !inSingle && ch === ':') {
        var next = content[i + 1];
        if (next === undefined || next === ' ') {
          var rawKey = content.slice(0, i).trim();
          var key = (rawKey[0] === '"' && rawKey[rawKey.length - 1] === '"')
            ? unquoteDouble(rawKey.slice(1, -1))
            : (rawKey[0] === "'" && rawKey[rawKey.length - 1] === "'")
              ? rawKey.slice(1, -1).replace(/''/g, "'")
              : rawKey;
          var valStr = content.slice(i + 1).trim();
          return { key: key, valStr: valStr };
        }
      }
    }
    return null;
  }

  function stripInlineComment(line) {
    var inDouble = false;
    var inSingle = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '\\' && inDouble) { i++; continue; }
      if (ch === '"' && !inSingle) { inDouble = !inDouble; continue; }
      if (ch === "'" && !inDouble) { inSingle = !inSingle; continue; }
      if (!inDouble && !inSingle && ch === '#' && (i === 0 || line[i - 1] === ' ')) {
        return line.slice(0, i).trimEnd();
      }
    }
    return line;
  }

  function parseYaml(text) {
    var rawLines = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    var lines = [];
    for (var i = 0; i < rawLines.length; i++) {
      var cleaned = stripInlineComment(rawLines[i]);
      var trimmed = cleaned.trim();
      if (!trimmed || trimmed === '---' || trimmed === '...') continue;
      var indent = cleaned.length - cleaned.trimStart().length;
      lines.push({ indent: indent, text: trimmed });
    }
    if (!lines.length) return {};

    var idx = 0;

    function parseBlock(minIndent) {
      if (idx >= lines.length) return null;
      var first = lines[idx];
      if (first.text === '-' || first.text.indexOf('- ') === 0) {
        return parseSequence(first.indent);
      }
      return parseMapping(first.indent, minIndent);
    }

    function parseSequence(seqIndent) {
      var arr = [];
      while (idx < lines.length) {
        var ln = lines[idx];
        if (ln.indent < seqIndent) break;
        if (ln.indent > seqIndent) break;
        if (!(ln.text === '-' || ln.text.indexOf('- ') === 0)) break;

        var afterDash = ln.text === '-' ? '' : ln.text.slice(2).trim();
        idx++;

        if (afterDash === '') {
          if (idx < lines.length && lines[idx].indent > seqIndent) {
            arr.push(parseBlock(seqIndent + 1));
          } else {
            arr.push(null);
          }
          continue;
        }

        var kv = splitYamlKeyValue(afterDash);
        if (kv) {
          var obj = {};
          if (kv.valStr === '') {
            if (idx < lines.length && lines[idx].indent > seqIndent) {
              obj[kv.key] = parseBlock(seqIndent + 1);
            } else {
              obj[kv.key] = null;
            }
          } else {
            obj[kv.key] = parseYamlScalar(kv.valStr);
          }
          var childIndent = seqIndent + 2;
          while (idx < lines.length && lines[idx].indent >= childIndent) {
            var cln = lines[idx];
            if (cln.indent !== childIndent) {
              if (cln.indent < childIndent) break;
            }
            var ckv = splitYamlKeyValue(cln.text);
            if (!ckv) break;
            idx++;
            if (ckv.valStr === '') {
              if (idx < lines.length && lines[idx].indent > cln.indent) {
                obj[ckv.key] = parseBlock(cln.indent + 1);
              } else {
                obj[ckv.key] = null;
              }
            } else {
              obj[ckv.key] = parseYamlScalar(ckv.valStr);
            }
          }
          arr.push(obj);
        } else {
          arr.push(parseYamlScalar(afterDash));
        }
      }
      return arr;
    }

    function parseMapping(mapIndent) {
      var obj = {};
      while (idx < lines.length) {
        var ln = lines[idx];
        if (ln.indent < mapIndent) break;
        if (ln.indent > mapIndent) break;
        var kv = splitYamlKeyValue(ln.text);
        if (!kv) break;
        idx++;
        if (kv.valStr === '') {
          if (idx < lines.length && lines[idx].indent > mapIndent) {
            obj[kv.key] = parseBlock(mapIndent + 1);
          } else {
            obj[kv.key] = null;
          }
        } else {
          obj[kv.key] = parseYamlScalar(kv.valStr);
        }
      }
      return obj;
    }

    return parseBlock(0);
  }

  // ── Distant Reading Payload Builder ───────────────────────────────────────
  function round2(n) {
    var v = Number(n);
    return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
  }

  function compactExcerpts(pairExcerpts) {
    var out = {};
    if (!pairExcerpts || typeof pairExcerpts !== 'object') return out;
    var keys = Object.keys(pairExcerpts);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var list = pairExcerpts[k];
      if (!Array.isArray(list) || !list.length) continue;
      out[k] = list.slice(0, 3).map(function (ex) {
        var txt = typeof ex === 'string' ? ex : String((ex && (ex.text || ex.sentence || ex.excerpt)) || '');
        txt = txt.replace(/\s+/g, ' ').trim();
        return txt.length > 240 ? txt.slice(0, 237) + '...' : txt;
      }).filter(Boolean);
    }
    return out;
  }

  function buildPayload(state, meta) {
    var st = state || {};
    var m = meta || {};
    var rawText = String(st.rawText || '');
    var wordCount = m.wordCount || (rawText.trim() ? rawText.trim().split(/\s+/).length : 0);

    var chars = Array.isArray(st.detectedCharacters) ? st.detectedCharacters.slice(0, 120) : [];
    var metricsNodes = (st.lastMetrics && Array.isArray(st.lastMetrics.nodes)) ? st.lastMetrics.nodes : [];
    var nodeMap = {};
    metricsNodes.forEach(function (n) {
      if (n && n.id) nodeMap[n.id] = n;
    });

    var charactersOut = chars.map(function (c) {
      var mn = nodeMap[c.id] || {};
      return {
        id: String(c.id || ''),
        name: String(c.name || c.label || ''),
        count: Number(c.count || mn.count || 0),
        enabled: c.enabled !== false,
        aliases: Array.isArray(c.aliases) ? c.aliases.map(String).slice(0, 12) : [],
        community: Number(mn.community != null ? mn.community : (mn.communityId != null ? mn.communityId : (c.community || 0))),
        degree: Number(mn.degree || c.degree || 0),
        weightedDegree: Number(mn.weightedDegree || mn.strength || c.weightedDegree || 0),
        centrality: round2(mn.betweenness != null ? mn.betweenness : (mn.centrality != null ? mn.centrality : (c.centrality || 0)))
      };
    });

    var rawEdges = (st.lastMetrics && Array.isArray(st.lastMetrics.edges)) ? st.lastMetrics.edges : [];
    var edgesOut = rawEdges.slice(0, 250).map(function (e) {
      return {
        source: String(e.source || e.a || ''),
        target: String(e.target || e.b || ''),
        weight: Number(e.weight || e.count || 0)
      };
    });

    var stylisticsOut = null;
    if (st.stylistics && st.stylistics.readability) {
      var r = st.stylistics.readability;
      var lex = st.stylistics.lexical || st.stylistics.vocabulary || {};
      var curve = Array.isArray(st.stylistics.curve || st.stylistics.pacingCurve)
        ? (st.stylistics.curve || st.stylistics.pacingCurve).slice(0, 32).map(function (pt) {
          return {
            label: String(pt.label || pt.segment || ''),
            fk: round2(pt.fleschKincaidGrade != null ? pt.fleschKincaidGrade : pt.fk),
            lix: round2(pt.lix),
            avgSentenceLength: round2(pt.avgSentenceLength || pt.asl)
          };
        })
        : [];
      stylisticsOut = {
        readability: {
          wordCount: Number(r.wordCount || wordCount),
          sentenceCount: Number(r.sentenceCount || 0),
          fleschKincaidGrade: round2(r.fleschKincaidGrade),
          fleschReadingEase: round2(r.fleschReadingEase),
          kandelMoles: round2(r.kandelMoles),
          gunningFog: round2(r.gunningFog),
          smog: round2(r.smog),
          ari: round2(r.ari),
          lix: round2(r.lix),
          avgSentenceLength: round2(r.avgSentenceLength),
          avgSyllablesPerWord: round2(r.avgSyllablesPerWord),
          avgWordLength: round2(r.avgWordLength)
        },
        lexical: {
          ttr: round2(lex.ttr),
          mattr: round2(lex.mattr),
          hapaxPct: round2(lex.hapaxPct != null ? lex.hapaxPct : (lex.hapaxPercentage != null ? lex.hapaxPercentage : lex.hapaxRatio)),
          yulesK: round2(lex.yulesK)
        },
        pacingCurve: curve
      };
    }

    var themesOut = null;
    if (st.themes) {
      var fields = Array.isArray(st.themes.fields) ? st.themes.fields.slice(0, 40).map(function (f) {
        var entry = {
          id: String(f.id || ''),
          label: String(f.label || f.name || ''),
          count: Number(f.count || f.hits || 0),
          density: round2(f.density || f.per1000 || f.per10k || 0)
        };
        if (f.description) entry.description = String(f.description).slice(0, 260);
        if (f.aiGenerated) entry.aiGenerated = true;
        if (Array.isArray(f.terms) && f.terms.length) entry.terms = f.terms.map(String).slice(0, 15);
        return entry;
      }) : [];
      var arcRaw = st.themes.arc;
      var arcList = Array.isArray(arcRaw) ? arcRaw : (arcRaw && Array.isArray(arcRaw.segments) ? arcRaw.segments : []);
      var arcOut = arcList.slice(0, 32).map(function (a, i) {
        var seg = {
          index: i,
          label: String(a.label || ('S' + (i + 1))),
          score: round2(a.score != null ? a.score : (a.sentiment != null ? a.sentiment : (a.valence != null ? a.valence : (a.smoothedValence != null ? a.smoothedValence : a.netValence))))
        };
        if (a.tension != null) seg.tension = round2(a.tension);
        if (a.mood) seg.mood = String(a.mood).slice(0, 40);
        if (a.summary) seg.summary = String(a.summary).slice(0, 260);
        if (a.isTurningPoint) seg.isTurningPoint = true;
        if (a.aiGenerated) seg.aiGenerated = true;
        return seg;
      });
      var kpRaw = Array.isArray(st.themes.keyphrases)
        ? st.themes.keyphrases
        : (st.themes.keyphrases && Array.isArray(st.themes.keyphrases.keyphrases) ? st.themes.keyphrases.keyphrases : []);
      var keyphrases = kpRaw.slice(0, 30).map(function (kp) {
        return {
          term: String(kp.term || kp.phrase || kp.word || ''),
          count: Number(kp.count || kp.freq || 0),
          score: round2(kp.score || 0)
        };
      });
      themesOut = {
        fields: fields,
        arc: arcOut,
        keyphrases: keyphrases,
        customThemes: Array.isArray(st.customThemes) ? st.customThemes.slice(0, 20).map(function (ct) {
          return {
            label: String(ct.label || ''),
            terms: Array.isArray(ct.terms) ? ct.terms.map(String).slice(0, 30) : []
          };
        }) : []
      };
    }

    var collocationsOut = [];
    var colRaw = [];
    if (Array.isArray(st.collocations)) {
      colRaw = st.collocations;
    } else if (st.collocations && typeof st.collocations === 'object') {
      if (Array.isArray(st.collocations.items)) {
        colRaw = st.collocations.items;
      } else if (Array.isArray(st.collocations.collocations)) {
        colRaw = st.collocations.collocations;
      } else if (Array.isArray(st.collocations.bigrams) || Array.isArray(st.collocations.trigrams)) {
        colRaw = [].concat(
          Array.isArray(st.collocations.bigrams) ? st.collocations.bigrams : [],
          Array.isArray(st.collocations.trigrams) ? st.collocations.trigrams : []
        ).sort(function (a, b) {
          return (Number(b.count || b.freq || 0) - Number(a.count || a.freq || 0)) ||
                 (Number(b.pmi || b.score || 0) - Number(a.pmi || a.score || 0));
        });
      }
    }
    collocationsOut = colRaw.slice(0, 50).map(function (c) {
      return {
        phrase: String(c.phrase || c.bigram || c.ngram || ((c.word1 || '') + ' ' + (c.word2 || '')).trim()),
        count: Number(c.count || c.freq || 0),
        pmi: round2(c.pmi || c.score || 0)
      };
    });

    var idiomsRaw = Array.isArray(st.idiomsResult)
      ? st.idiomsResult
      : (st.idiomsResult && Array.isArray(st.idiomsResult.items) ? st.idiomsResult.items : (st.idiomsResult && Array.isArray(st.idiomsResult.idioms) ? st.idiomsResult.idioms : []));
    var idiomsOut = idiomsRaw.slice(0, 50).map(function (idm) {
      return {
        phrase: String(idm.phrase || idm.expression || idm.text || ''),
        count: Number(idm.count || idm.freq || 0)
      };
    });

    return {
      schema: SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      book: {
        title: String(m.bookTitle || st.bookLabel || 'Untitled'),
        lang: String(st.lang || m.lang || 'en'),
        wordCount: Number(wordCount || 0),
        sectionCount: Number(m.sectionCount || (Array.isArray(st.sections) ? st.sections.length : 0))
      },
      scope: {
        mode: m.scopeMode || 'full',
        selectedSectionIndices: Array.isArray(m.selectedSectionIndices) ? m.selectedSectionIndices.slice(0, 200) : []
      },
      characters: charactersOut,
      edges: edgesOut,
      pairExcerpts: compactExcerpts(st.pairExcerpts),
      stylistics: stylisticsOut,
      themes: themesOut,
      collocations: {
        top: collocationsOut,
        idioms: idiomsOut
      }
    };
  }

  // ── EPUB Structure & YAML Injection / Reading ─────────────────────────────
  function htmlToPlainText(htmlString) {
    if (typeof DOMParser === 'undefined') {
      return String(htmlString || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    var parser = new DOMParser();
    var doc = parser.parseFromString(String(htmlString || ''), 'text/html');
    if (!doc || !doc.body) return '';
    var removeSel = 'script, style, svg, noscript';
    try {
      var junk = doc.body.querySelectorAll(removeSel);
      for (var i = 0; i < junk.length; i++) {
        if (junk[i].parentNode) junk[i].parentNode.removeChild(junk[i]);
      }
    } catch (_) {}
    var text = (doc.body.textContent || '').replace(/\r\n?/g, '\n');
    return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  async function extractEpubStructure(arrayBuffer) {
    var zip = parseZipEntries(arrayBuffer);
    var containerEntry = findEntry(zip.entries, 'META-INF/container.xml');
    var opfPath = 'OEBPS/content.opf';
    var opfXml = '';
    if (containerEntry) {
      var containerXml = await readZipEntryText(zip, containerEntry);
      var parsedOpf = findOpfPathFromContainerXml(containerXml);
      if (parsedOpf) opfPath = parsedOpf;
    }
    var opfEntry = findEntry(zip.entries, opfPath);
    if (opfEntry) {
      opfPath = opfEntry.name;
      opfXml = await readZipEntryText(zip, opfEntry);
    }
    var opfDir = opfPath.indexOf('/') !== -1 ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';

    var bookTitle = '';
    var lang = '';
    var manifestMap = {};
    var spineIds = [];

    if (opfXml && typeof DOMParser !== 'undefined') {
      var doc = new DOMParser().parseFromString(opfXml, 'application/xml');
      var titleEl = doc.querySelector('title');
      if (titleEl) bookTitle = (titleEl.textContent || '').trim();
      var langEl = doc.querySelector('language');
      if (langEl) lang = (langEl.textContent || '').trim().slice(0, 2).toLowerCase();
      var items = doc.querySelectorAll('manifest > item');
      for (var i = 0; i < items.length; i++) {
        var id = items[i].getAttribute('id') || '';
        var href = items[i].getAttribute('href') || '';
        var mediaType = items[i].getAttribute('media-type') || '';
        if (id && href) {
          manifestMap[id] = { id: id, href: href, mediaType: mediaType, path: resolveZipPath(opfDir, href) };
        }
      }
      var refs = doc.querySelectorAll('spine > itemref');
      for (var r = 0; r < refs.length; r++) {
        var idref = refs[r].getAttribute('idref') || '';
        if (idref) spineIds.push(idref);
      }
    }

    var sections = [];
    var textParts = [];
    for (var s = 0; s < spineIds.length; s++) {
      var mItem = manifestMap[spineIds[s]];
      if (!mItem) continue;
      if (!/xhtml|html|xml/i.test(mItem.mediaType || mItem.path)) continue;
      var entry = findEntry(zip.entries, mItem.path);
      if (!entry) continue;
      var html = await readZipEntryText(zip, entry);
      var txt = htmlToPlainText(html);
      if (!txt) continue;
      var heading = '';
      var hm = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
      if (hm) heading = htmlToPlainText(hm[1]).slice(0, 80);
      var wc = txt.split(/\s+/).filter(Boolean).length;
      sections.push({
        index: sections.length,
        id: mItem.id,
        path: entry.name,
        title: heading || ('Section ' + (sections.length + 1)),
        text: txt,
        wordCount: wc
      });
      textParts.push(txt);
    }

    return {
      opfPath: opfPath,
      opfDir: opfDir,
      opfXml: opfXml,
      bookTitle: bookTitle,
      lang: lang,
      sections: sections,
      fullText: textParts.join('\n\n')
    };
  }

  function hasDistantReadingYaml(arrayBuffer) {
    try {
      var zip = parseZipEntries(arrayBuffer);
      var lowerTarget = YAML_FILENAME.toLowerCase();
      for (var i = 0; i < zip.order.length; i++) {
        var name = zip.order[i];
        var base = name.split('/').pop().toLowerCase();
        if (base === lowerTarget) return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  async function readDistantReadingYaml(arrayBuffer) {
    try {
      var zip = parseZipEntries(arrayBuffer);
      var candidates = [];
      var containerEntry = findEntry(zip.entries, 'META-INF/container.xml');
      if (containerEntry) {
        var containerXml = await readZipEntryText(zip, containerEntry);
        var opfPath = findOpfPathFromContainerXml(containerXml);
        if (opfPath) {
          var opfDir = opfPath.indexOf('/') !== -1 ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
          candidates.push((opfDir ? opfDir + '/' : '') + YAML_FILENAME);
        }
      }
      candidates.push('OEBPS/' + YAML_FILENAME, 'META-INF/' + YAML_FILENAME, YAML_FILENAME);

      var matched = null;
      for (var i = 0; i < candidates.length; i++) {
        matched = findEntry(zip.entries, candidates[i]);
        if (matched) break;
      }
      if (!matched) {
        var lowerTarget = YAML_FILENAME.toLowerCase();
        for (var j = 0; j < zip.order.length; j++) {
          if (zip.order[j].split('/').pop().toLowerCase() === lowerTarget) {
            matched = zip.entries[zip.order[j]];
            break;
          }
        }
      }
      if (!matched) return { found: false, path: '', yaml: '', data: null };

      var yamlText = await readZipEntryText(zip, matched);
      var data = parseYaml(yamlText);
      return { found: true, path: matched.name, yaml: yamlText, data: data };
    } catch (err) {
      return { found: false, path: '', yaml: '', data: null, error: err && err.message ? err.message : String(err) };
    }
  }

  function ensureOpfManifestItem(opfXml, yamlHref) {
    if (!opfXml) return opfXml;
    if (opfXml.indexOf('id="' + MANIFEST_ITEM_ID + '"') !== -1 || opfXml.indexOf("id='" + MANIFEST_ITEM_ID + "'") !== -1) {
      return opfXml;
    }
    var itemTag = '    <item id="' + MANIFEST_ITEM_ID + '" href="' + yamlHref + '" media-type="' + YAML_MEDIA_TYPE + '"/>\n';
    if (/<\/manifest\s*>/i.test(opfXml)) {
      return opfXml.replace(/<\/manifest\s*>/i, itemTag + '  </manifest>');
    }
    return opfXml;
  }

  async function injectDistantReadingYamlBytes(arrayBuffer, yamlText) {
    var zip = parseZipEntries(arrayBuffer);
    var containerEntry = findEntry(zip.entries, 'META-INF/container.xml');
    var opfPath = '';
    var opfDir = '';
    if (containerEntry) {
      var containerXml = await readZipEntryText(zip, containerEntry);
      opfPath = findOpfPathFromContainerXml(containerXml);
      if (opfPath) {
        var resolvedOpf = findEntry(zip.entries, opfPath);
        if (resolvedOpf) opfPath = resolvedOpf.name;
        opfDir = opfPath.indexOf('/') !== -1 ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
      }
    }

    var yamlPath = opfPath
      ? ((opfDir ? opfDir + '/' : '') + YAML_FILENAME)
      : ('META-INF/' + YAML_FILENAME);
    var yamlHref = opfDir && yamlPath.indexOf(opfDir + '/') === 0
      ? yamlPath.slice(opfDir.length + 1)
      : YAML_FILENAME;

    var encoder = new TextEncoder();
    var outEntries = [];
    var skipLower = {};
    skipLower['mimetype'] = true;
    skipLower[yamlPath.toLowerCase()] = true;

    // 1. mimetype MUST be first and uncompressed
    outEntries.push({
      name: 'mimetype',
      data: encoder.encode('application/epub+zip'),
      store: true
    });

    // 2. Copy all existing entries; patch OPF manifest only (never touch <spine>)
    for (var i = 0; i < zip.order.length; i++) {
      var name = zip.order[i];
      if (!name || skipLower[name.toLowerCase()]) continue;
      var entry = zip.entries[name];
      if (opfPath && name === opfPath) {
        var opfXml = await readZipEntryText(zip, entry);
        var updatedOpf = ensureOpfManifestItem(opfXml, yamlHref);
        outEntries.push({ name: name, data: encoder.encode(updatedOpf), store: false });
      } else {
        var raw = await readZipEntryBytes(zip, entry);
        outEntries.push({ name: name, data: raw, store: entry.method === 0 });
      }
    }

    // 3. Write cmt-distant-reading.yaml
    outEntries.push({
      name: yamlPath,
      data: encoder.encode(String(yamlText || '')),
      store: false
    });

    var bytes = await buildZipBytes(outEntries);
    return { bytes: bytes, yamlPath: yamlPath };
  }

  async function injectDistantReadingYaml(arrayBuffer, yamlText) {
    var res = await injectDistantReadingYamlBytes(arrayBuffer, yamlText);
    return {
      blob: new Blob([res.bytes], { type: 'application/epub+zip' }),
      yamlPath: res.yamlPath
    };
  }

  async function readEpubBufferFromDesktop(target, relPath) {
    if (!root.Desktop || typeof root.Desktop.readByPath !== 'function') {
      throw new Error('Desktop file API unavailable.');
    }
    var res = await root.Desktop.readByPath(target || 'customBooks', relPath, { encoding: 'base64' });
    if (!res || !res.ok || !res.content) {
      throw new Error((res && res.error) || 'Could not read EPUB file.');
    }
    var binary = atob(res.content);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }

  var api = {
    YAML_FILENAME: YAML_FILENAME,
    SCHEMA_VERSION: SCHEMA_VERSION,
    parseZipEntries: parseZipEntries,
    readZipEntryBytes: readZipEntryBytes,
    readZipEntryText: readZipEntryText,
    buildZipBytes: buildZipBytes,
    buildZipBlob: buildZipBlob,
    toYaml: toYaml,
    parseYaml: parseYaml,
    buildPayload: buildPayload,
    extractEpubStructure: extractEpubStructure,
    hasDistantReadingYaml: hasDistantReadingYaml,
    readDistantReadingYaml: readDistantReadingYaml,
    injectDistantReadingYamlBytes: injectDistantReadingYamlBytes,
    injectDistantReadingYaml: injectDistantReadingYaml,
    readEpubBufferFromDesktop: readEpubBufferFromDesktop
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.EpubYamlService = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
