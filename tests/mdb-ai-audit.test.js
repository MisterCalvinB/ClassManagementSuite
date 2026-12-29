/**
 * Unit tests for Phase 1 (19-type deterministic content verifiers)
 * and Phase 2 (MdbAiAuditEngine semantic QA & high-risk filtering).
 */
'use strict';

const assert = require('assert');
const cv = require('../js/manage-database/db-verifier-content.js');
require('../js/manage-database/db-verifier-content-learning.js');
require('../js/manage-database/db-verifier-content-assessment.js');
const auditEngine = require('../js/manage-database/mdb-ai-audit-engine.js');

async function run() {
  // 1. Verify all 19 structured DB types have registered content checkers
  const allTypes = [
    'wordbanks', 'quotebanks', 'dictations', 'gapfillbanks', 'errorbanks',
    'sentencebanks', 'storybanks', 'quizzes', 'references',
    'testbanks', 'competences', 'phases', 'criteria', 'scales',
    'chips', 'badgebanks', 'modebanks', 'rolebanks', 'reporttemplates'
  ];
  for (const tk of allTypes) {
    assert.strictEqual(cv.hasContentChecker(tk), true, 'Missing content checker for ' + tk);
  }

  // 2. Learning content rules
  const gfIssues = cv.verifyRecordsContent([
    { sentence: 'She walked to the park.', removedWord: 'bicycle' }
  ], 'gapfillbanks', { fileName: 'gf.js' });
  assert.ok(gfIssues.some(i => i.ruleCode === 'gapfill_word_not_in_sentence'), 'Should flag missing removedWord');

  const ebIssues = cv.verifyRecordsContent([
    { erroneous: 'He go to school.', correct: 'he go to school.' }
  ], 'errorbanks', { fileName: 'eb.js' });
  assert.ok(ebIssues.some(i => i.ruleCode === 'errorbank_identical_pair'), 'Should flag identical pair');

  const qzIssues = cv.verifyRecordsContent([
    {
      question: 'Capital of France?',
      'answer 1': 'Paris',
      'answer 2': 'Paris',
      'answer 3': 'Lyon',
      'answer 4': 'Marseille',
      correctAnswer: 'Paris'
    }
  ], 'quizzes', { fileName: 'qz.js' });
  assert.ok(qzIssues.some(i => i.ruleCode === 'quiz_duplicate_options'), 'Should flag duplicate quiz options');

  const sbIssues = cv.verifyRecordsContent([
    { title: 'T1', part1: 'Hello', part2: '', part3: 'world !' }
  ], 'sentencebanks', { fileName: 'sb.js' });
  assert.ok(sbIssues.some(i => i.ruleCode === 'sentencebank_part_gap'), 'Should flag part gap');
  assert.ok(sbIssues.some(i => i.ruleCode === 'sentencebank_seam_spacing'), 'Should flag seam spacing');

  const stIssues = cv.verifyRecordsContent([
    {
      title: 'Story 1',
      synopsis: 'Short synopsis',
      stages: { start: { text: 'Begin', choices: [{ label: 'Go', next: 'missing_stage' }] } }
    }
  ], 'storybanks', { fileName: 'st.js' });
  assert.ok(stIssues.some(i => i.ruleCode === 'story_dead_branch'), 'Should flag dead branch');

  // 3. Assessment & curriculum rules
  const compIssues = cv.verifyRecordsContent([
    { id: 'c1', code: 'C1', title: 'Reading', linkedCompetenceIds: ['does-not-exist'] }
  ], 'competences', { fileName: 'comp.js' });
  assert.ok(compIssues.some(i => i.ruleCode === 'competence_dangling_link'), 'Should flag dangling competence link');

  const badgeIssues = cv.verifyRecordsContent([
    { label: 'Helpful', tone: 'positive', coefficient: -2, meaning: 'Helps peers' }
  ], 'badgebanks', { fileName: 'badge.js' });
  assert.ok(badgeIssues.some(i => i.ruleCode === 'badge_tone_coeff_mismatch'), 'Should flag tone/coeff mismatch');

  const scaleIssues = cv.verifyRecordsContent([
    { key: 's1', label: 'Scale 1', thresholds: { 1: 0, 2: 50, 3: 40 } }
  ], 'scales', { fileName: 'scale.js' });
  assert.ok(scaleIssues.some(i => i.ruleCode === 'scale_non_monotonic_thresholds'), 'Should flag non-monotonic thresholds');

  const tplIssues = cv.verifyRecordsContent([
    { name: 'Report A', htmlBody: '<p style="color:red">{{studentName</p>' }
  ], 'reporttemplates', { fileName: 'tpl.js' });
  assert.ok(tplIssues.some(i => i.ruleCode === 'template_unbalanced_placeholders'), 'Should flag unbalanced placeholders');
  assert.ok(tplIssues.some(i => i.ruleCode === 'template_inline_styles'), 'Should flag inline styles');

  // 4. AI audit engine risk classification & filtering
  assert.strictEqual(auditEngine.getRiskLevel('wordbanks', 'etymology', 'ai_semantic'), 'high');
  assert.strictEqual(auditEngine.getRiskLevel('wordbanks', 'ipa', 'ai_semantic'), 'high');
  assert.strictEqual(auditEngine.getRiskLevel('quotebanks', 'author', 'ai_semantic'), 'high');
  assert.strictEqual(auditEngine.getRiskLevel('quizzes', 'correctAnswer', 'ai_quiz_fact_check'), 'high');
  assert.strictEqual(auditEngine.getRiskLevel('wordbanks', 'definition', 'ai_definition_pos'), 'low');
  assert.strictEqual(auditEngine.getRiskLevel('wordbanks', 'french', 'ai_translations'), 'medium');

  const sampleProposals = [
    { id: '1', typeKey: 'wordbanks', field: 'definition', ruleCode: 'ai_definition_pos', status: 'pending', fixable: true, suggestedValue: 'Better def', riskLevel: 'low' },
    { id: '2', typeKey: 'wordbanks', field: 'ipa', ruleCode: 'ai_ipa', status: 'pending', fixable: true, suggestedValue: '/test/', riskLevel: 'high' },
    { id: '3', typeKey: 'wordbanks', field: 'etymology', ruleCode: 'ai_etymology', status: 'pending', fixable: true, suggestedValue: 'From Latin', riskLevel: 'high' },
    { id: '4', typeKey: 'wordbanks', field: 'exampleSentence', ruleCode: 'ai_example_usage', status: 'pending', fixable: false, suggestedValue: null, riskLevel: 'low' }
  ];
  const safeOnly = auditEngine.filterSafeAutoAccept(sampleProposals);
  assert.deepStrictEqual(safeOnly.map(x => x.id), ['1'], 'Accept All Safe must skip high-risk and non-fixable items');

  // 5. End-to-end mocked auditWordbankTargets
  const mockSlm = {
    async ensureReady() { return { ok: true }; },
    async generateJson() {
      return {
        ok: true,
        json: {
          issues: [
            { w: 'bank', field: 'def', rule: 'definition_pos', reason: 'Unclear sense', suggestion: 'A financial institution' },
            { w: 'bank', field: 'ipa', rule: 'ipa', reason: 'Check stress', suggestion: '/bæŋk/' }
          ]
        }
      };
    }
  };
  const targets = [
    { fi: 0, ri: 0, fileName: 'wb.js', sourceLanguage: 'en', rec: { id: 'w1', word: 'bank', definition: 'place', ipa: 'bank' } }
  ];
  const res = await auditEngine.auditWordbankTargets(targets, { slmService: mockSlm });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.issues.length, 2);
  assert.strictEqual(res.issues[0].field, 'definition');
  assert.strictEqual(res.issues[0].riskLevel, 'low');
  assert.strictEqual(res.issues[0].source, 'ai_audit');
  assert.strictEqual(res.issues[1].riskLevel, 'high');

  console.log('mdb-ai-audit.test.js: all assertions passed');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
