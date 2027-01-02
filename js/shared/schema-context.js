/**
 * js/shared/schema-context.js
 * Unified catalog & prompt-ready formatter for all CMT database schemas.
 * Aggregates the 19 schemas in MdbSchemaVerifier (js/manage-database/schema-verifier.js)
 * plus the 2 roster schemas in CmtSchemas (js/shared/cmt-schemas.js), with optional
 * compact key notes from WordbankSchema (js/shared/wordbank-schema.js).
 */
(function (root, factory) {
  var mdbRef = (typeof module === 'object' && module.exports && typeof require === 'function')
    ? (function () { try { return require('../manage-database/schema-verifier.js'); } catch (_) { return null; } })()
    : (root && root.MdbSchemaVerifier ? root.MdbSchemaVerifier : null);
  var cmtRef = (typeof module === 'object' && module.exports && typeof require === 'function')
    ? (function () { try { return require('./cmt-schemas.js'); } catch (_) { return null; } })()
    : (root && root.CmtSchemas ? root.CmtSchemas : null);
  var wbRef = (typeof module === 'object' && module.exports && typeof require === 'function')
    ? (function () { try { return require('./wordbank-schema.js'); } catch (_) { return null; } })()
    : (root && root.WordbankSchema ? root.WordbankSchema : null);

  var api = factory(mdbRef, cmtRef, wbRef);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.SchemaContext = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (mdbRef, cmtRef, wbRef) {
  'use strict';

  var ROSTER_SCHEMA_KEYS = ['app-class-groups', 'app-admin-groups'];

  var ROSTER_APPS_MAP = {
    'app-class-groups': ['Group Editor', 'Class Management', 'Grade Sheet', 'Planner'],
    'app-admin-groups': ['Administrative Groups', 'Schedule Maker']
  };

  var EXTRA_NOTES = {
    wordbanks: 'In-memory/UI uses canonical field names (listed above), while on-disk .js files saved by Manage Database compact them to short keys via WordbankSchema.compactWordbankArray(). Both forms are accepted on import. Array fields take string arrays.',
    quizzes: 'correctAnswer must match the exact text of one of "answer 1" .. "answer 4".',
    criteria: 'minPoints must be strictly less than maxPoints; interval must be > 0.',
    scales: 'minGrade must be strictly less than maxGrade.',
    storybanks: 'stages is an object (or array) describing branching story nodes.',
    references: 'Can be saved as an array of flattened entries or a manual envelope with chapters[].',
    'app-class-groups': 'Preserve stable uuid values when updating existing students.',
    'app-admin-groups': 'Stored as a JSON map keyed by student uuid.'
  };

  function _getMdb() {
    if (mdbRef && mdbRef.APP_SCHEMA_CATALOG) return mdbRef;
    if (typeof window !== 'undefined' && window.MdbSchemaVerifier) return window.MdbSchemaVerifier;
    return null;
  }

  function _getCmt() {
    if (cmtRef && cmtRef.APP_SCHEMAS) return cmtRef;
    if (typeof window !== 'undefined' && window.CmtSchemas) return window.CmtSchemas;
    return null;
  }

  function _getWb() {
    if (wbRef && wbRef.CANONICAL_TO_SHORT) return wbRef;
    if (typeof window !== 'undefined' && window.WordbankSchema) return window.WordbankSchema;
    return null;
  }

  function _normalizeType(t) {
    if (Array.isArray(t)) return t.join(' | ');
    return String(t || 'string');
  }

  function _getAllEntries() {
    var entries = [];
    var mdb = _getMdb();
    if (mdb && mdb.APP_SCHEMA_CATALOG) {
      var mdbKeys = Object.keys(mdb.APP_SCHEMA_CATALOG);
      for (var i = 0; i < mdbKeys.length; i++) {
        var k = mdbKeys[i];
        var spec = mdb.APP_SCHEMA_CATALOG[k];
        if (!spec || !Array.isArray(spec.fields)) continue;
        var reqCount = 0;
        for (var f = 0; f < spec.fields.length; f++) {
          if (spec.fields[f].required) reqCount += 1;
        }
        var apps = Array.isArray(spec.apps) ? spec.apps.slice() : [];
        var vars = Array.isArray(spec.expectedVars) ? spec.expectedVars.slice() : [];
        entries.push({
          id: k,
          typeKey: k,
          label: spec.label || k,
          apps: apps,
          expectedVars: vars,
          defaultExt: '.js',
          fields: spec.fields,
          fieldCount: spec.fields.length,
          requiredCount: reqCount,
          source: 'manage-database',
          searchText: (k + ' ' + (spec.label || '') + ' ' + apps.join(' ') + ' ' + vars.join(' ')).toLowerCase()
        });
      }
    }

    var cmt = _getCmt();
    if (cmt && cmt.APP_SCHEMAS) {
      for (var r = 0; r < ROSTER_SCHEMA_KEYS.length; r++) {
        var rk = ROSTER_SCHEMA_KEYS[r];
        var rSpec = cmt.APP_SCHEMAS[rk];
        if (!rSpec || !Array.isArray(rSpec.fields)) continue;
        var rReqCount = 0;
        for (var rf = 0; rf < rSpec.fields.length; rf++) {
          if (rSpec.fields[rf].required) rReqCount += 1;
        }
        var shortId = rk.replace(/^app-/, '');
        var rApps = ROSTER_APPS_MAP[rk] ? ROSTER_APPS_MAP[rk].slice() : ['Class Management Tools'];
        var rVars = rSpec.varName ? [rSpec.varName] : [];
        entries.push({
          id: shortId,
          typeKey: rk,
          label: rSpec.name || shortId,
          apps: rApps,
          expectedVars: rVars,
          defaultExt: rSpec.defaultExt || '.js',
          fields: rSpec.fields,
          fieldCount: rSpec.fields.length,
          requiredCount: rReqCount,
          source: 'cmt-schemas',
          searchText: (shortId + ' ' + rk + ' ' + (rSpec.name || '') + ' ' + rApps.join(' ') + ' ' + rVars.join(' ')).toLowerCase()
        });
      }
    }

    return entries;
  }

  function listSchemas() {
    return _getAllEntries().map(function (e) {
      return {
        id: e.id,
        typeKey: e.typeKey,
        label: e.label,
        apps: e.apps,
        expectedVars: e.expectedVars,
        defaultExt: e.defaultExt,
        fieldCount: e.fieldCount,
        requiredCount: e.requiredCount,
        source: e.source,
        searchText: e.searchText
      };
    });
  }

  function getSchemaById(id) {
    var target = String(id || '').trim().toLowerCase();
    if (!target) return null;
    var all = _getAllEntries();
    for (var i = 0; i < all.length; i++) {
      if (all[i].id.toLowerCase() === target || all[i].typeKey.toLowerCase() === target) {
        return all[i];
      }
    }
    return null;
  }

  function _sampleValueForField(fd, schemaId) {
    if (fd.enumVals && fd.enumVals.length > 0) return fd.enumVals[0];
    if (fd.isHexColor) return '#5b8fcc';

    var key = fd.key || '';
    var primary = Array.isArray(fd.type) ? fd.type[0] : (fd.type || 'string');

    if (key === 'correctAnswer' && schemaId === 'quizzes') return 'Option A';
    if (key === 'answer 1') return 'Option A';
    if (key === 'answer 2') return 'Option B';
    if (key === 'minPoints' || key === 'minGrade') return 0;
    if (key === 'maxPoints' || key === 'maxGrade') return 20;
    if (key === 'interval') return 1;
    if (key === 'dob') return '2012-05-14';
    if (key === 'id' || key === 'uuid') return 'item-001';
    if (key === 'htmlBody') return '<p>Student report content</p>';
    if (key === 'stages') return { start: { text: 'Opening scene', choices: [] } };

    if (primary === 'number') return 1;
    if (primary === 'boolean') return false;
    if (primary === 'array') return ['example'];
    if (primary === 'object') return {};
    if (primary === 'date') return '2012-05-14';

    if (key === 'word') return 'resilient';
    if (key === 'title' || key === 'name' || key === 'label' || key === 'role') return 'Sample ' + key;
    if (key === 'question') return 'Sample question prompt?';
    if (key === 'quote') return 'Sample quote text.';
    if (key === 'sentence') return 'She ___ to school every day.';
    if (key === 'removedWord') return 'goes';
    if (key === 'correct') return 'He goes home.';
    if (key === 'erroneous') return 'He go home.';
    if (key === 'firstName') return 'ALICE';
    if (key === 'lastName') return 'MARTIN';
    return 'string';
  }

  function buildExampleRecord(entry) {
    if (!entry || !Array.isArray(entry.fields)) return {};
    var sample = {};
    var count = 0;
    for (var i = 0; i < entry.fields.length; i++) {
      var fd = entry.fields[i];
      if (!fd || !fd.key) continue;
      if (fd.required || count < 6) {
        sample[fd.key] = _sampleValueForField(fd, entry.id);
        count += 1;
      }
    }
    return sample;
  }

  function formatSchemaSpec(id, options) {
    var entry = typeof id === 'object' && id && id.fields ? id : getSchemaById(id);
    if (!entry) return '';
    var opts = options || {};
    var includeExample = opts.includeExample !== false;

    var lines = [];
    lines.push('Schema: ' + entry.label + ' (#' + entry.id + ')');
    if (entry.apps.length) {
      lines.push('Used by: ' + entry.apps.join(', '));
    }
    if (entry.expectedVars.length) {
      lines.push('Expected JS variable: ' + entry.expectedVars.join(' | '));
    } else if (entry.defaultExt === '.json') {
      lines.push('Format: JSON object');
    }

    lines.push('Fields:');
    for (var i = 0; i < entry.fields.length; i++) {
      var fd = entry.fields[i];
      if (!fd || !fd.key) continue;
      var parts = ['- ' + fd.key + ': ' + _normalizeType(fd.type)];
      if (fd.required) parts.push('(required)');
      if (fd.isHexColor) parts.push('[#RGB or #RRGGBB]');
      if (fd.enumVals && fd.enumVals.length) {
        parts.push('values: ' + fd.enumVals.join(' | '));
      }
      lines.push(parts.join(' '));
    }

    var note = EXTRA_NOTES[entry.typeKey] || EXTRA_NOTES[entry.id];
    if (note) {
      lines.push('Note: ' + note);
    }

    var wb = entry.id === 'wordbanks' ? _getWb() : null;
    if (wb && wb.CANONICAL_TO_SHORT) {
      var pairs = Object.keys(wb.CANONICAL_TO_SHORT)
        .filter(function (k) { return wb.CANONICAL_TO_SHORT[k] !== k; })
        .map(function (k) { return k + ' -> ' + wb.CANONICAL_TO_SHORT[k]; });
      if (pairs.length) {
        lines.push('On-disk compact key mapping: ' + pairs.join(', '));
      }
    }

    if (includeExample) {
      var exampleRec = buildExampleRecord(entry);
      if (entry.typeKey === 'app-admin-groups') {
        lines.push('Minimal file example (.json):');
        var wrapped = {};
        wrapped['st-a1b2c3d4'] = exampleRec;
        lines.push('```json\n' + JSON.stringify(wrapped, null, 2) + '\n```');
      } else if (entry.expectedVars.length) {
        var varName = entry.expectedVars[0];
        var outArr = [exampleRec];
        if (wb && typeof wb.compactWordbankArray === 'function') {
          outArr = wb.compactWordbankArray(outArr);
        }
        lines.push('Minimal file example (.js, exact Manage Database format):');
        lines.push('```js\n// ' + varName + '\n// lastModified: 2027-01-01T00:00:00.000Z\nconst ' + varName + ' = ' + JSON.stringify(outArr, null, 2) + ';\n```');
      } else {
        lines.push('Minimal file example (.json):');
        lines.push('```json\n' + JSON.stringify([exampleRec], null, 2) + '\n```');
      }
    }

    return lines.join('\n');
  }

  return {
    listSchemas: listSchemas,
    getSchemaById: getSchemaById,
    buildExampleRecord: buildExampleRecord,
    formatSchemaSpec: formatSchemaSpec
  };
});
