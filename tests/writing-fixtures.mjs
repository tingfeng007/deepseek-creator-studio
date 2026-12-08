// Deterministic model outputs for pipeline plumbing tests, not provider-quality evidence.
export const bodyDraft = {
  title: '第一篇图文这样写', titles: ['从读者问题开始写', '图文写作的三个检查'],
  opening: '先明确读者，再找到一个实际问题。假设你正在写第一篇图文，读者是下班后只有半小时的新手，本篇只处理“内容从哪里开始”这个问题。把想讲的所有知识缩小成一个能完成的动作，后面每段都围绕它展开。',
  blocks: [
    { sectionId: 's1', text: '第一步，列出读者在什么情境下卡住。例如准备发一篇收纳教程，先记录需要整理的物品和可用空间，再选择一个抽屉作为示例。写下整理前的具体困难，并核对这个困难是否能在本文提供的步骤中得到回应。' },
    { sectionId: 's2', text: '第二步，把方法拆成有输入和输出的步骤。先打开空白文档，分别填写准备材料、操作顺序和完成标准；每步只说明一个动作。如果发现某一步还需要额外工具，就补上取得工具的方法或说明使用条件，避免读者执行到一半停住。' },
    { sectionId: 's3', text: '第三步，检查标题中的承诺是否已经交付。把草稿交给一个不了解背景的人，记录他在哪一段需要补充解释；再核对页面之间是否重复。如果有两页说的是同一件事，就合并内容，腾出一页放具体例子和检查方式。' },
  ],
  closing: '最后保存草稿，按这些步骤自行试走一次。这个方法帮助组织信息，实际效果还取决于题目和素材；没有提供的经历与数据需要自己补充记录。',
  topics: ['图文创作', '写作方法', '内容整理', '新手写作', '创作清单'],
};
export const fixturePlan = count => ({
  recipeId: 'tutorial', reader: '准备第一篇图文的新手', situation: '下班后只有半小时可以写作', problem: '不知道如何把主题拆成读者可以执行的步骤', promise: '整理出有对象、动作和检查方式的草稿', boundary: '这是写作组织方法，具体经验和事实需要用户核验',
  sections: Array.from({ length: count - 1 }, (_, i) => ({ id: 's' + (i + 1), heading: ['明确读者', '拆解步骤', '核对交付'][i] ?? `核对第${i + 1}个环节`, keyPoint: ['缩小问题', '写清动作', '检查承诺'][i] ?? '补上适用条件', action: ['列出一个具体场景', '填写每步的输入和输出', '核对标题与正文'][i] ?? '记录需要补充的信息', example: '假设新手先整理一个抽屉，再记录操作和检查方式', exampleKind: 'hypothetical', sourceIds: [] })), sources: [],
});
export const fixturePackage = ids => ({
  pages: ids.map((id, index) => ({ id, heading: ['从一个问题开始', '先明确读者', '拆成清楚步骤', '检查是否有用'][index] ?? `检查条件${index}`, copy: ['为下班后只有半小时的新手，整理第一篇图文的写作顺序。', '列出读者的具体情境与困难，再选择一个能够完成的小问题作为文章对象。', '把准备材料、操作动作、完成标准分别填写清楚，检查是否缺少前置条件。', '对照标题核对承诺，合并重复段落，保存一份带具体例子和边界说明的草稿。'][index] ?? `第${index}项：记录额外材料，补上独立的检查条件和下一步动作。`, imagePrompt: `Quiet editorial desk illustration showing ${['one notebook', 'reader planning cards', 'three distinct action cards', 'a final checklist'][index] ?? index}, teal and cream palette, no letters`, template: index === 0 ? 'cover' : 'cards' })),
  design: { style: 'calm editorial illustration', palette: ['#173C42', '#F5F1E8', '#E1B66B'], template: 'editorial' },
});
export function fixtureCritique(candidate) {
  return { summary: '模型辅助审稿：步骤和场景可以定位到原文，事实仍需人工核验。', checks: ['audience', 'usefulness', 'structure', 'voice', 'claims', 'promise'].map(criterion => ({ criterion, status: 'pass', evidence: candidate.body.slice(0, 24), fix: '' })) };
}
export function stageValue(prompt) {
  switch (prompt.stage) {
    case 'topics': return { topics: [{ id: 'one', title: '从一个问题开始创作', angle: '先明确读者情境，再把写作拆成可以检查的动作', audience: '图文创作新人', reason: '以一篇草稿为对象，步骤明确便于尝试', outline: ['明确读者与问题', '找到可执行的步骤', '检查承诺与素材'] }] };
    case 'plan': return { ...fixturePlan(prompt.pageCount), recipeId: prompt.recipe === 'auto' ? 'tutorial' : prompt.recipe };
    case 'draft': return { ...structuredClone(bodyDraft), blocks: prompt.plan.sections.map((section, i) => ({ sectionId: section.id, text: bodyDraft.blocks[i]?.text ?? `额外步骤${i}：列出所需材料和执行条件，检查是否适用于当前题目；如果条件不足，先记录需要补充的信息。` })) };
    case 'package': return fixturePackage(prompt.pageIds);
    case 'review': case 'recheck': return fixtureCritique(prompt.candidate);
    case 'repair': return { body: prompt.candidate.body };
    default: throw new Error('Unsupported fixture stage ' + prompt.stage);
  }
}
