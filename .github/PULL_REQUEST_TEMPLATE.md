## 改动说明 / Summary
- 关联板块：
- 核心改动：

## 开源与工程门禁自查 / Checklist
- [ ] 已运行 `npm run build` 且构建产物校验通过
- [ ] 已运行 `npm run check` 且全量测试 100% 通过
- [ ] `src/style.css` 遵守 [DESIGN.md](../DESIGN.md)：零字面量色值（`#hex`/`rgb`/`hsl`），仅使用 10 个合法宿主 `--dsw-alias-*` 令牌
- [ ] `src/locales.js` 保持中英文键位与 `{placeholder}` 100% 对齐
- [ ] 未包含任何真实 API Key、个人本机路径或 `.env*` 文件
