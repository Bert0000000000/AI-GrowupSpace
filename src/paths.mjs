import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(SRC_DIR, '..');
const CONFIG_PATH = path.join(REPO_ROOT, 'AgentSkillbookService', 'kb.config.json');

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return {};
  }
}

export const config = loadConfig();

/** 知识库记录目录：环境变量 > 测试根目录 > 本机 kb.config.json > 仓库内 kb/ */
export function resolveKbDir() {
  if (process.env.AGENT_SKILLBOOK_KB_DIR) return path.resolve(process.env.AGENT_SKILLBOOK_KB_DIR);
  if (process.env.AGENT_SKILLBOOK_ROOT) {
    return path.join(path.resolve(process.env.AGENT_SKILLBOOK_ROOT), '1-知识库', '技术', 'Agent 学习');
  }
  if (config.kbDir) return path.resolve(REPO_ROOT, config.kbDir);
  return path.join(REPO_ROOT, 'kb');
}

/** 服务返回给浏览器的页面：环境变量 > 测试根目录 > 配置 > 仓库根目录 */
export function resolveHtmlPath() {
  const candidates = [
    process.env.AGENT_SKILLBOOK_HTML,
    process.env.AGENT_SKILLBOOK_ROOT
      ? path.join(path.resolve(process.env.AGENT_SKILLBOOK_ROOT), '3-输出站', '工具', 'Agent技能书.html')
      : '',
    config.html ? path.resolve(REPO_ROOT, config.html) : '',
    path.join(REPO_ROOT, 'Agent技能书.html'),
  ].filter(Boolean);
  return candidates.find(p => fs.existsSync(p)) || path.join(REPO_ROOT, 'Agent技能书.html');
}

/** 从知识库目录指向仓库根目录页面的 Markdown 链接（跨盘时退化为 file:///）。 */
export function relativePageLink(kbDir) {
  const abs = path.join(REPO_ROOT, 'Agent技能书.html');
  let rel = path.relative(kbDir, abs).split(path.sep).join('/');
  if (!rel || path.isAbsolute(rel) || /^[A-Za-z]:/.test(rel)) {
    rel = 'file:///' + abs.split(path.sep).join('/');
  }
  return rel;
}
