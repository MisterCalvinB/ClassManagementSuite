/**
 * js/shared/cmt-schemas.js
 * Shared CMT application schema definitions and exporters for Data Studio.
 * Single source of truth for Data Studio Converter (`pages/database-converter.html`)
 * and aligned with `js/manage-database/schema-verifier.js` and `js/shared/wordbank-schema.js`.
 */
(function (root, factory) {
  var WordbankSchemaRef = (typeof module === 'object' && module.exports && typeof require === 'function')
    ? (function () { try { return require('./wordbank-schema.js'); } catch (_) { return null; } })()
    : (root && root.WordbankSchema ? root.WordbankSchema : null);
  var api = factory(WordbankSchemaRef);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.CmtSchemas = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (WordbankSchemaRef) {
  'use strict';

  var DEFAULT_CRITERION_GRADES = ['6', '5.5', '5', '4.5', '4', '3.5', '3', '2.5', '2', '1.5', '1'];

  var DEFAULT_GRADE_COLORS = {
    '6': '#16a34a',
    '5.5': '#4d7c0f',
    '5': '#65a30d',
    '4.5': '#ca8a04',
    '4': '#d97706',
    '3.5': '#f97316',
    '3': '#ea580c',
    '2.5': '#e11d48',
    '2': '#dc2626',
    '1.5': '#991b1b',
    '1': '#7f1d1d'
  };

  var APP_SCHEMAS = {
    'app-grade-criteria': {
      name: 'Grade Sheet Criteria',
      targetFolder: 'user',
      defaultExt: '.js',
      varName: 'XLSM_CRITERIA',
      fields: [
        { key: 'name', label: 'Criterion Name', type: 'string', required: true, aliases: ['name', 'criterion', 'critère', 'critere', 'title', 'compétence', 'competence', 'label', 'nom'] },
        { key: 'minPoints', label: 'Min Points', type: 'number', required: true, aliases: ['minpoints', 'min points', 'min', 'minimum', 'pts min'] },
        { key: 'maxPoints', label: 'Max Points', type: 'number', required: true, aliases: ['maxpoints', 'max points', 'max', 'maximum', 'points', 'total', 'barème', 'bareme', 'pts'] },
        { key: 'interval', label: 'Step / Interval', type: 'number', required: false, aliases: ['interval', 'intervalle', 'step', 'pas'] },
        { key: 'pointCoefficient', label: 'Coefficient / Weight', type: 'number', required: false, aliases: ['pointcoefficient', 'weight', 'coeff', 'coefficient', 'pondération', 'ponderation'] },
        { key: 'competenceIds', label: 'Linked Competence IDs', type: 'string', required: false, aliases: ['competenceids', 'competences', 'linked competences', 'standards'] }
      ]
    },
    'app-competences': {
      name: 'Competence Portfolio Bank',
      targetFolder: 'customCompetences',
      defaultExt: '.js',
      varName: 'customCompetenceBank',
      fields: [
        { key: 'id', label: 'ID', type: 'string', required: false, aliases: ['id', 'identifier', 'uuid'] },
        { key: 'code', label: 'Code / Reference', type: 'string', required: true, aliases: ['code', 'standard', 'reference', 'ref', 'key', 'num', 'numéro', 'numero'] },
        { key: 'title', label: 'Competence Title', type: 'string', required: true, aliases: ['title', 'titre', 'name', 'nom', 'standard title', 'intitulé', 'intitule', 'libellé', 'libelle'] },
        { key: 'subjectId', label: 'Subject ID', type: 'string', required: false, aliases: ['subjectid', 'subject', 'matière', 'matiere', 'discipline'] },
        { key: 'category', label: 'Domain / Strand', type: 'string', required: false, aliases: ['category', 'catégorie', 'categorie', 'domain', 'domaine', 'strand'] },
        { key: 'subCategory', label: 'Sub-Domain', type: 'string', required: false, aliases: ['subcategory', 'sous-catégorie', 'sous-categorie', 'sous-domaine', 'substrand', 'focale'] },
        { key: 'level', label: 'Level / Cycle', type: 'string', required: false, aliases: ['level', 'niveau', 'cefr', 'cycle'] },
        { key: 'yearLevel', label: 'Year Level', type: 'string', required: false, aliases: ['yearlevel', 'year', 'année', 'annee', 'classe', 'grade'] },
        { key: 'semester', label: 'Semester', type: 'string', required: false, aliases: ['semester', 'semestre', 'term', 'periode'] },
        { key: 'description', label: 'Statement / Details', type: 'string', required: false, aliases: ['description', 'desc', 'statement', 'texte', 'détails', 'details', 'critères', 'criteres'] },
        { key: 'tags', label: 'Tags', type: 'string', required: false, aliases: ['tags', 'mots-clés', 'keywords', 'labels'] },
        { key: 'comments', label: 'Comments', type: 'string', required: false, aliases: ['comments', 'commentaires', 'notes', 'remarques'] },
        { key: 'sampleTasks', label: 'Sample Tasks', type: 'string', required: false, aliases: ['sampletasks', 'sample tasks', 'tasks', 'exemples'] }
      ]
    },
    'app-class-groups': {
      name: 'Class Roster',
      targetFolder: 'user',
      defaultExt: '.js',
      varName: 'STUDENTS_ROSTER',
      fields: [
        { key: 'firstName', label: 'First Name', type: 'string', required: true, aliases: ['firstname', 'first name', 'prenom', 'prénom', 'given name'] },
        { key: 'lastName', label: 'Last Name', type: 'string', required: false, aliases: ['lastname', 'last name', 'nom', 'nom de famille', 'family name', 'surname'] },
        { key: 'customName', label: 'Nickname / Alias', type: 'string', required: false, aliases: ['customname', 'custom name', 'nickname', 'surnom', 'alias'] },
        { key: 'dob', label: 'Date of Birth', type: 'date', required: false, aliases: ['dob', 'date of birth', 'naissance', 'birthday', 'date de naissance'] },
        { key: 'gender', label: 'Gender', type: 'string', required: false, aliases: ['gender', 'sexe', 'sex', 'genre'] },
        { key: 'adminClass', label: 'Class / Group', type: 'string', required: false, aliases: ['class', 'classe', 'admin class', 'group', 'groupe', 'division'] },
        { key: 'sen', label: 'SEN / Special Needs', type: 'boolean', required: false, aliases: ['sen', 'special needs', 'besoins particuliers', 'pai', 'pap', 'pps'] }
      ]
    },
    'app-wordbank': {
      name: 'Vocabulary Bank',
      targetFolder: 'customWordbanks',
      defaultExt: '.js',
      varName: 'customVocabBank',
      fields: [
        { key: 'word', label: 'Word / Term', type: 'string', required: true, aliases: ['word', 'w', 'mot', 'wort', 'parola', 'vocabulary', 'terme', 'term'] },
        { key: 'sourceLanguage', label: 'Source Language', type: 'string', required: false, aliases: ['sourcelanguage', 'source language', 'lang', 'language', 'langue source'] },
        { key: 'english', label: 'English Translation', type: 'string', required: false, aliases: ['english', 'anglais', 'en', 'eng'] },
        { key: 'french', label: 'French Translation', type: 'string', required: false, aliases: ['french', 'français', 'francais', 'fr'] },
        { key: 'german', label: 'German Translation', type: 'string', required: false, aliases: ['german', 'allemand', 'de', 'deutsch'] },
        { key: 'italian', label: 'Italian Translation', type: 'string', required: false, aliases: ['italian', 'italien', 'it', 'italiano'] },
        { key: 'ipa', label: 'IPA', type: 'string', required: false, aliases: ['ipa', 'pronunciation', 'prononciation', 'phonetic'] },
        { key: 'partOfSpeech', label: 'Part of Speech', type: 'string', required: false, aliases: ['part of speech', 'pos', 'nature', 'grammaire', 'type'] },
        { key: 'level', label: 'CEFR Level', type: 'string', required: false, aliases: ['level', 'lvl', 'niveau', 'cefr', 'difficulty'] },
        { key: 'theme', label: 'Topic / Theme', type: 'string', required: false, aliases: ['theme', 'thm', 'thème', 'category', 'catégorie', 'categorie', 'topic'] },
        { key: 'definition', label: 'Definition', type: 'string', required: false, aliases: ['definition', 'def', 'définition', 'meaning'] },
        { key: 'exampleSentence', label: 'Example Sentence', type: 'string', required: false, aliases: ['examplesentence', 'example', 'ex', 'exemple', 'sentence'] },
        { key: 'synonyms', label: 'Synonyms', type: 'string', required: false, aliases: ['synonyms', 'syn', 'synonymes'] },
        { key: 'antonyms', label: 'Antonyms', type: 'string', required: false, aliases: ['antonyms', 'ant', 'antonymes'] },
        { key: 'collocations', label: 'Collocations', type: 'string', required: false, aliases: ['collocations', 'col', 'expressions'] },
        { key: 'keywords', label: 'Keywords / Tags', type: 'string', required: false, aliases: ['keywords', 'kw', 'tags', 'mots-clés'] }
      ]
    },
    'app-quiz': {
      name: 'Quiz Question Bank',
      targetFolder: 'customQuizzes',
      defaultExt: '.js',
      varName: 'customQuizBank',
      fields: [
        { key: 'question', label: 'Question Prompt', type: 'string', required: true, aliases: ['question', 'prompt', 'item', 'consigne', 'question text', 'stem'] },
        { key: 'answer 1', label: 'Answer 1', type: 'string', required: true, aliases: ['answer 1', 'answer1', 'optiona', 'option 1', 'choice a', 'choix 1', 'a', 'reponse a'] },
        { key: 'answer 2', label: 'Answer 2', type: 'string', required: true, aliases: ['answer 2', 'answer2', 'optionb', 'option 2', 'choice b', 'choix 2', 'b', 'reponse b'] },
        { key: 'answer 3', label: 'Answer 3', type: 'string', required: false, aliases: ['answer 3', 'answer3', 'optionc', 'option 3', 'choice c', 'choix 3', 'c', 'reponse c'] },
        { key: 'answer 4', label: 'Answer 4', type: 'string', required: false, aliases: ['answer 4', 'answer4', 'optiond', 'option 4', 'choice d', 'choix 4', 'd', 'reponse d'] },
        { key: 'correctAnswer', label: 'Correct Answer', type: 'string', required: true, aliases: ['correctanswer', 'correct answer', 'answer', 'correct', 'réponse', 'solution', 'bonne reponse'] },
        { key: 'theme', label: 'Theme / Topic', type: 'string', required: false, aliases: ['theme', 'thème', 'topic', 'category', 'catégorie'] },
        { key: 'keyword', label: 'Keyword / Tag', type: 'string', required: false, aliases: ['keyword', 'mot-clé', 'tag', 'subtopic'] }
      ]
    },
    'app-admin-groups': {
      name: 'Administrative Groups',
      targetFolder: 'user',
      defaultExt: '.json',
      fields: [
        { key: 'firstName', label: 'First Name', type: 'string', required: true, aliases: ['firstname', 'first name', 'prenom', 'prénom', 'given name'] },
        { key: 'lastName', label: 'Last Name', type: 'string', required: false, aliases: ['lastname', 'last name', 'nom', 'nom de famille', 'family name', 'surname'] },
        { key: 'adminClass', label: 'Admin Class', type: 'string', required: false, aliases: ['class', 'classe', 'groupe', 'admin class', 'division'] },
        { key: 'dob', label: 'Date of Birth', type: 'date', required: false, aliases: ['dob', 'date of birth', 'naissance', 'birthday', 'date de naissance'] },
        { key: 'gender', label: 'Gender', type: 'string', required: false, aliases: ['gender', 'sexe', 'sex', 'genre'] },
        { key: 'studentNumber', label: 'Student ID / INE', type: 'string', required: false, aliases: ['studentnumber', 'student number', 'student id', 'ine', 'matricule'] },
        { key: 'regime', label: 'Regime (DP/EXT/INT)', type: 'string', required: false, aliases: ['regime', 'régime', 'dp', 'ext', 'int'] },
        { key: 'exitPermission', label: 'Exit Permission', type: 'string', required: false, aliases: ['exitpermission', 'exit', 'sortie', 'autorisation sortie', 'aut', 'acc'] },
        { key: 'guardian1Name', label: 'Guardian 1 Name', type: 'string', required: false, aliases: ['guardian', 'guardian1name', 'parent 1', 'responsable 1', 'parent'] },
        { key: 'guardian1Phone', label: 'Guardian 1 Phone', type: 'string', required: false, aliases: ['guardian1phone', 'phone', 'tel', 'téléphone', 'telephone', 'mobile'] },
        { key: 'guardian1Email', label: 'Guardian 1 Email', type: 'string', required: false, aliases: ['guardian1email', 'email', 'e-mail', 'courriel', 'mail', 'contact'] },
        { key: 'address', label: 'Address', type: 'string', required: false, aliases: ['address', 'adresse', 'domicile'] },
        { key: 'emergencyContact', label: 'Emergency Contact', type: 'string', required: false, aliases: ['emergencycontact', 'emergency', 'urgence'] },
        { key: 'sen', label: 'SEN (boolean)', type: 'boolean', required: false, aliases: ['sen', 'special needs', 'besoins particuliers'] },
        { key: 'senDetails', label: 'SEN Details / PAI / PAP', type: 'string', required: false, aliases: ['sendetails', 'accommodations', 'pai', 'pap', 'aménagements', 'amenagements'] },
        { key: 'medicalNotes', label: 'Medical Notes', type: 'string', required: false, aliases: ['medicalnotes', 'medical', 'allergies', 'santé'] }
      ]
    }
  };

  function _toBool(val) {
    return val === true || /^(1|true|yes|oui|ja|si|y|o)$/i.test(String(val || '').trim());
  }

  function _rowToObj(row, activeCols) {
    var obj = {};
    for (var i = 0; i < activeCols.length; i++) {
      var name = activeCols[i] && activeCols[i].col ? activeCols[i].col.name : activeCols[i];
      obj[name] = row[i];
    }
    return obj;
  }

  function formatAppExport(formatKey, transformedRows, activeCols) {
    var rows = Array.isArray(transformedRows) ? transformedRows : [];
    var cols = Array.isArray(activeCols) ? activeCols : [];

    switch (formatKey) {
      case 'app-grade-criteria': {
        var criteriaList = rows.map(function (r, idx) {
          var obj = _rowToObj(r, cols);
          var minP = obj.minPoints != null && obj.minPoints !== '' && !isNaN(Number(obj.minPoints)) ? Number(obj.minPoints) : 0;
          var maxP = obj.maxPoints != null && obj.maxPoints !== '' && !isNaN(Number(obj.maxPoints)) ? Number(obj.maxPoints) : 20;
          if (minP >= maxP) maxP = minP + 1;
          var interval = obj.interval != null && obj.interval !== '' && !isNaN(Number(obj.interval)) && Number(obj.interval) > 0 ? Number(obj.interval) : 1;
          var comments = {};
          var colors = {};
          DEFAULT_CRITERION_GRADES.forEach(function (g) {
            comments[g] = '';
            colors[g] = DEFAULT_GRADE_COLORS[g] || '#d97706';
          });
          var crit = {
            name: String(obj.name || ('Criterion ' + (idx + 1))).trim(),
            minPoints: minP,
            maxPoints: maxP,
            interval: interval,
            grades: DEFAULT_CRITERION_GRADES.slice(),
            comments: comments,
            colors: colors
          };
          if (obj.pointCoefficient != null && obj.pointCoefficient !== '' && !isNaN(Number(obj.pointCoefficient))) {
            crit.pointCoefficient = Number(obj.pointCoefficient);
          }
          if (obj.competenceIds != null && String(obj.competenceIds).trim() !== '') {
            crit.competenceIds = String(obj.competenceIds).split(/[,;]/).map(function (s) { return s.trim(); }).filter(Boolean);
          }
          return crit;
        });
        return {
          outputText: 'const XLSM_CRITERIA = ' + JSON.stringify(criteriaList, null, 2) + ';\n',
          filename: 'correction-criteria.js',
          mimeType: 'application/javascript;charset=utf-8;'
        };
      }

      case 'app-competences': {
        var compList = rows.map(function (r) {
          var obj = _rowToObj(r, cols);
          var codeStr = String(obj.code || '').trim();
          var titleStr = String(obj.title || codeStr || 'Competence Title').trim();
          if (!codeStr) codeStr = titleStr;
          var idStr = String(obj.id || ('comp_' + codeStr.toLowerCase().replace(/[^a-z0-9]/g, '_'))).trim();
          var tagsArr = typeof obj.tags === 'string' && obj.tags.trim()
            ? obj.tags.split(/[,;]/).map(function (s) { return s.trim(); }).filter(Boolean)
            : [];
          return {
            id: idStr,
            code: codeStr,
            title: titleStr,
            subjectId: String(obj.subjectId || 'anglais').trim(),
            category: String(obj.category || 'General').trim(),
            subCategory: String(obj.subCategory || '').trim(),
            yearLevel: String(obj.yearLevel || 'all').trim(),
            semester: String(obj.semester || 'all').trim(),
            level: String(obj.level || '').trim(),
            description: String(obj.description || '').trim(),
            tags: tagsArr,
            comments: String(obj.comments || '').trim(),
            sampleTasks: String(obj.sampleTasks || '').trim()
          };
        });
        return {
          outputText: 'const customCompetenceBank = ' + JSON.stringify(compList, null, 2) + ';\n',
          filename: 'custom-competences.js',
          mimeType: 'application/javascript;charset=utf-8;'
        };
      }

      case 'app-class-groups': {
        var studentList = rows.map(function (r) {
          var obj = _rowToObj(r, cols);
          var rand = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
          return {
            uuid: 'st-' + rand,
            firstName: String(obj.firstName || '').trim().toUpperCase(),
            lastName: String(obj.lastName || '').trim().toUpperCase(),
            customName: String(obj.customName || '').trim(),
            dob: String(obj.dob || '').trim(),
            adminClass: String(obj.adminClass || '').trim().toUpperCase(),
            gender: String(obj.gender || '').trim().toUpperCase(),
            sen: _toBool(obj.sen),
            enrollments: []
          };
        });
        return {
          outputText: 'const STUDENTS_ROSTER = ' + JSON.stringify(studentList, null, 2) + ';\n',
          filename: 'students.js',
          mimeType: 'application/javascript;charset=utf-8;'
        };
      }

      case 'app-wordbank': {
        var wbArrayFields = { synonyms: 1, antonyms: 1, collocations: 1, keywords: 1 };
        var wbSchema = WordbankSchemaRef || (typeof WordbankSchema !== 'undefined' ? WordbankSchema : null);
        var wordList = rows.map(function (r) {
          var obj = _rowToObj(r, cols);
          var rec = { word: String(obj.word || '').trim() };
          ['sourceLanguage', 'english', 'french', 'german', 'italian', 'ipa', 'partOfSpeech', 'level', 'theme', 'definition', 'exampleSentence', 'synonyms', 'antonyms', 'collocations', 'keywords'].forEach(function (k) {
            var val = obj[k];
            if (k === 'theme' && (val === undefined || val === null || String(val).trim() === '') && obj.category) {
              val = obj.category;
            }
            if (val === undefined || val === null || String(val).trim() === '') return;
            if (wbArrayFields[k] && typeof val === 'string') {
              var parts = val.split(/[,;/]+/).map(function (s) { return s.trim(); }).filter(Boolean);
              if (parts.length) rec[k] = parts;
            } else {
              rec[k] = String(val).trim();
            }
          });
          if (wbSchema && typeof wbSchema.normalizeWordbankRecord === 'function') {
            rec = wbSchema.normalizeWordbankRecord(rec);
          }
          return rec;
        }).filter(function (rec) { return rec && rec.word; });
        var outputWb = (wbSchema && typeof wbSchema.compactWordbankArray === 'function')
          ? wbSchema.compactWordbankArray(wordList)
          : wordList;
        return {
          outputText: 'const customVocabBank = ' + JSON.stringify(outputWb, null, 2) + ';\n',
          filename: 'custom-wordbank.js',
          mimeType: 'application/javascript;charset=utf-8;'
        };
      }

      case 'app-quiz': {
        var quizList = rows.map(function (r) {
          var obj = _rowToObj(r, cols);
          var a1 = obj['answer 1'] != null ? String(obj['answer 1']).trim() : (obj.optionA != null ? String(obj.optionA).trim() : '');
          var a2 = obj['answer 2'] != null ? String(obj['answer 2']).trim() : (obj.optionB != null ? String(obj.optionB).trim() : '');
          var a3 = obj['answer 3'] != null ? String(obj['answer 3']).trim() : (obj.optionC != null ? String(obj.optionC).trim() : '');
          var a4 = obj['answer 4'] != null ? String(obj['answer 4']).trim() : (obj.optionD != null ? String(obj.optionD).trim() : '');
          var answers = [a1, a2, a3, a4];
          var rawCorr = String(obj.correctAnswer != null ? obj.correctAnswer : (obj.answer != null ? obj.answer : '')).trim();
          var letterMap = { A: 0, B: 1, C: 2, D: 3 };
          var upperCorr = rawCorr.toUpperCase();
          var resolvedCorr = rawCorr;
          if (upperCorr in letterMap && answers[letterMap[upperCorr]]) {
            resolvedCorr = answers[letterMap[upperCorr]];
          } else if (/^[1-4]$/.test(rawCorr) && answers[parseInt(rawCorr, 10) - 1]) {
            resolvedCorr = answers[parseInt(rawCorr, 10) - 1];
          }
          var qObj = { question: String(obj.question || '').trim() };
          if (a1) qObj['answer 1'] = a1;
          if (a2) qObj['answer 2'] = a2;
          if (a3) qObj['answer 3'] = a3;
          if (a4) qObj['answer 4'] = a4;
          if (resolvedCorr) qObj.correctAnswer = resolvedCorr;
          if (obj.theme != null && String(obj.theme).trim() !== '') qObj.theme = String(obj.theme).trim();
          if (obj.keyword != null && String(obj.keyword).trim() !== '') qObj.keyword = String(obj.keyword).trim();
          return qObj;
        }).filter(function (q) { return q.question; });
        return {
          outputText: 'const customQuizBank = ' + JSON.stringify(quizList, null, 2) + ';\n',
          filename: 'quiz-bank.js',
          mimeType: 'application/javascript;charset=utf-8;'
        };
      }

      case 'app-admin-groups': {
        var adminStudents = {};
        var nowIso = new Date().toISOString();
        rows.forEach(function (r) {
          var obj = _rowToObj(r, cols);
          var rand = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
          var uuid = String(obj.uuid || ('st-' + rand)).trim();
          adminStudents[uuid] = {
            firstName: String(obj.firstName || obj.name || '').trim().toUpperCase(),
            lastName: String(obj.lastName || '').trim().toUpperCase(),
            dob: String(obj.dob || '').trim(),
            adminClass: String(obj.adminClass || '').trim().toUpperCase(),
            gender: String(obj.gender || '').trim().toUpperCase(),
            sen: _toBool(obj.sen),
            senDetails: String(obj.senDetails || obj.accommodations || '').trim(),
            studentNumber: String(obj.studentNumber || '').trim(),
            regime: String(obj.regime || '').trim(),
            exitPermission: String(obj.exitPermission || '').trim(),
            guardian1Name: String(obj.guardian1Name || '').trim(),
            guardian1Phone: String(obj.guardian1Phone || '').trim(),
            guardian1Email: String(obj.guardian1Email || obj.contact || '').trim(),
            address: String(obj.address || '').trim(),
            emergencyContact: String(obj.emergencyContact || '').trim(),
            medicalNotes: String(obj.medicalNotes || '').trim(),
            updatedAt: nowIso
          };
        });
        return {
          outputText: JSON.stringify({ students: adminStudents, actions: [] }, null, 2),
          filename: 'administrative-groups.json',
          mimeType: 'application/json;charset=utf-8;'
        };
      }

      default:
        return null;
    }
  }

  return {
    DEFAULT_CRITERION_GRADES: DEFAULT_CRITERION_GRADES,
    DEFAULT_GRADE_COLORS: DEFAULT_GRADE_COLORS,
    APP_SCHEMAS: APP_SCHEMAS,
    formatAppExport: formatAppExport
  };
});
