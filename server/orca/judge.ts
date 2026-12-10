import vm from 'node:vm';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import type { OrcaCodeFile, OrcaCodingTier, OrcaJudgeCheck, OrcaJudgeVerdict } from '../../shared/orca';
import { programmaticEnabled } from '../experiment-runtime';

const execFileAsync = promisify(execFile);

function extractInlineScripts(html: string): { index: number; code: string; isModule: boolean }[] {
  const scripts: { index: number; code: string; isModule: boolean }[] = [];
  const regex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = regex.exec(html))) {
    const attrs = match[1] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const typeMatch = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs);
    const scriptType = typeMatch?.[1]?.toLowerCase() || '';
    if (scriptType && !['text/javascript', 'application/javascript', 'module'].includes(scriptType)) continue;
    const code = match[2].trim();
    if (!code) continue;
    idx++;
    scripts.push({ index: idx, code, isModule: scriptType === 'module' });
  }
  return scripts;
}

function checkJsSyntax(code: string, filename: string, isModule: boolean): string | null {
  try {
    // Strip top-level ESM import/export lines only for lightweight syntax parsing when type="module"
    const source = isModule
      ? code
          .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?/gm, '')
          .replace(/^\s*import\s+['"][^'"]+['"];?/gm, '')
          .replace(/^\s*export\s+(?:default\s+)?/gm, '')
      : code;
    new vm.Script(source, { filename });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export async function evaluateCodingArtifact(params: {
  html?: string;
  files: OrcaCodeFile[];
  tier: OrcaCodingTier;
  runDir?: string;
  runtimeErrors?: string[];
}): Promise<OrcaJudgeVerdict> {
  const checks: OrcaJudgeCheck[] = [];
  const html = params.html?.trim() || params.files.find(f => f.language === 'html')?.content?.trim() || '';

  // 1. Entry & HTML Structure Check
  if (html) {
    const hasBodyContent = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, '').trim().length > 0
      || /<(?:canvas|svg|iframe|input|button|table)\b/i.test(html);
    if (!hasBodyContent) {
      checks.push({
        name: 'HTML 结构与可视内容',
        kind: 'syntax',
        status: 'warn',
        summary: 'HTML 入口缺少可见 DOM 内容或交互元素。',
      });
    } else {
      checks.push({
        name: 'HTML 结构与可视内容',
        kind: 'syntax',
        status: 'pass',
        summary: `已检测到完整可渲染 HTML（${html.length} 字符）。`,
      });
    }

    // 2. Inline JavaScript Syntax Check via Node vm.Script
    const inlineScripts = extractInlineScripts(html);
    const jsErrors: string[] = [];
    for (const script of inlineScripts) {
      const err = checkJsSyntax(script.code, `inline-script-${script.index}.js`, script.isModule);
      if (err) jsErrors.push(`Script #${script.index}: ${err}`);
    }
    if (jsErrors.length) {
      checks.push({
        name: '内联脚本语法检查',
        kind: 'syntax',
        status: 'fail',
        summary: `发现 ${jsErrors.length} 处 JavaScript 语法错误。`,
        details: jsErrors.join('\n').slice(0, 2000),
      });
    } else if (inlineScripts.length > 0) {
      checks.push({
        name: '内联脚本语法检查',
        kind: 'syntax',
        status: 'pass',
        summary: `${inlineScripts.length} 段内联脚本全部通过语法校验。`,
      });
    }

    // 3. Sandbox Security & CSP Hygiene Check
    const externalScripts = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]);
    const allowedCdn = /^https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh)\//i;
    const blocked = externalScripts.filter(src => /^https?:\/\//i.test(src) && !allowedCdn.test(src));
    if (blocked.length) {
      checks.push({
        name: '沙箱 CSP 依赖校验',
        kind: 'security',
        status: 'warn',
        summary: `检测到 ${blocked.length} 个未在沙箱白名单内的外部脚本源，预览时会被拦截。`,
        details: blocked.join('\n'),
      });
    } else {
      checks.push({
        name: '沙箱 CSP 依赖校验',
        kind: 'security',
        status: 'pass',
        summary: externalScripts.length ? '外部 CDN 脚本均符合沙箱安全策略。' : '纯自包含代码，无外部脚本依赖风险。',
      });
    }
  } else if (params.files.length > 0) {
    checks.push({
      name: '代码文件完整性',
      kind: 'syntax',
      status: 'pass',
      summary: `共产出 ${params.files.length} 个源码文件。`,
    });
  } else {
    checks.push({
      name: '产物完整性',
      kind: 'syntax',
      status: 'fail',
      summary: '未检测到任何可预览的 HTML 或源码文件。',
    });
  }

  // 4. Multi-file JSON & JS syntax check
  const jsonErrors: string[] = [];
  const fileJsErrors: string[] = [];
  for (const file of params.files) {
    if (file.language === 'json') {
      try {
        JSON.parse(file.content);
      } catch (error) {
        jsonErrors.push(`${file.path}: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else if (file.language === 'javascript') {
      const err = checkJsSyntax(file.content, file.path, /\b(?:import|export)\b/.test(file.content));
      if (err) fileJsErrors.push(`${file.path}: ${err}`);
    }
  }
  if (jsonErrors.length) {
    checks.push({
      name: 'JSON 配置校验',
      kind: 'syntax',
      status: 'fail',
      summary: `${jsonErrors.length} 个 JSON 文件格式无效。`,
      details: jsonErrors.join('\n').slice(0, 1500),
    });
  }
  if (fileJsErrors.length) {
    checks.push({
      name: 'JS 模块语法校验',
      kind: 'syntax',
      status: 'fail',
      summary: `${fileJsErrors.length} 个 JS 文件存在语法错误。`,
      details: fileJsErrors.join('\n').slice(0, 1500),
    });
  }

  // 5. Optional Tier-2 Local Python syntax check when .py files exist in runDir
  if (params.tier === 'tier2-sandbox' && programmaticEnabled() && params.runDir) {
    const pyFiles = params.files.filter(f => f.language === 'python').slice(0, 5);
    if (pyFiles.length > 0) {
      const absPaths = pyFiles.map(f => path.join(params.runDir!, f.path)).filter(p => fs.existsSync(p));
      if (absPaths.length > 0) {
        try {
          await execFileAsync('python3', ['-m', 'py_compile', ...absPaths], { timeout: 10_000 });
          checks.push({
            name: 'Python 编译校验',
            kind: 'typecheck',
            status: 'pass',
            summary: `${absPaths.length} 个 Python 文件通过 py_compile 校验。`,
          });
        } catch (error) {
          const stderr = (error as { stderr?: string })?.stderr || (error instanceof Error ? error.message : String(error));
          checks.push({
            name: 'Python 编译校验',
            kind: 'typecheck',
            status: 'fail',
            summary: 'Python 语法编译未通过。',
            details: String(stderr).slice(0, 1500),
          });
        }
      }
    }
  }

  // 6. Browser Runtime Errors (reported live from Sandboxed Preview iframe)
  const runtimeErrors = (params.runtimeErrors || []).filter(Boolean);
  if (runtimeErrors.length > 0) {
    checks.push({
      name: '浏览器运行时监控',
      kind: 'runtime',
      status: 'fail',
      summary: `预览沙箱捕获到 ${runtimeErrors.length} 条运行时异常。`,
      details: runtimeErrors.join('\n').slice(0, 2000),
    });
  }

  // Aggregate deterministic score
  let score = 100;
  for (const check of checks) {
    if (check.status === 'fail') score -= 35;
    else if (check.status === 'warn') score -= 12;
  }
  score = Math.max(0, Math.min(100, score));

  const hasFail = checks.some(c => c.status === 'fail');
  const hasWarn = checks.some(c => c.status === 'warn');
  const status: OrcaJudgeVerdict['status'] = hasFail ? 'fail' : hasWarn ? 'warn' : 'pass';
  const passed = checks.filter(c => c.status === 'pass').length;
  const summary = hasFail
    ? `客观裁判未通过（${score}/100）：${checks.find(c => c.status === 'fail')?.summary || '存在错误'}`
    : hasWarn
      ? `客观裁判基本通过（${score}/100），有 ${checks.filter(c => c.status === 'warn').length} 项提醒。`
      : `客观裁判全部通过（${score}/100 · ${passed}/${checks.length} 项通过）。`;

  return {
    status,
    score,
    summary,
    checks,
    checkedAt: new Date().toISOString(),
    ...(runtimeErrors.length ? { runtimeErrors } : {}),
  };
}
