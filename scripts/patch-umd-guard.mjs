/**
 * UMD 产物样式注入 Node 安全守卫（2026-11-27）
 *
 * 背景：vite lib 模式把 9 个组件的 CSS 合并成一段 <style> 注入代码放在 UMD 顶层，
 * Node require 时没有 document → 第一行就抛 ReferenceError（document is not defined）。
 * 源码与 Vite 版本无需改动，仅对构建产物做两处文本替换（变量名由正则动态捕获，
 * 因为 Vite 在 default-only 与 named+default 两种输出结构下会生成不同的压缩变量名）。
 *
 * 安全设计：
 *   - 开头/结尾标记各必须匹配恰好 1 次，否则立即报错退出（防止 Vite 升级后结构变化静默失效）。
 *   - 幂等：守卫已存在则跳过。
 * 用法：node scripts/patch-umd-guard.mjs（由 npm run build 自动调用）
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'ljs-tools', 'index.umd.cjs');
let raw = readFileSync(target, 'utf8');

// 幂等检测：守卫形式是 if(typeof document<"u"){<var>=document.createElement("style")
const GUARDED = /if\(typeof document<"u"\)\{\w+=document\.createElement\("style"\)/;
if (GUARDED.test(raw)) {
  console.log('守卫已存在，跳过（幂等）。');
  process.exit(0);
}

// 动态捕获 Vite 生成的变量名（如 Ae / at），并验证首尾使用的是同一个变量
const HEAD_RE = /var (\w+)=document\.createElement\("style"\);\1\.textContent=/;
const headMatch = raw.match(HEAD_RE);
if (!headMatch) {
  console.error('补丁失配：未找到样式注入开头标记（var <变量>=document.createElement("style")）。');
  console.error('可能原因：Vite 版本升级导致产物结构变化，请人工核对后再修改本脚本。');
  process.exit(1);
}
const varName = headMatch[1];
const headCount = raw.split(headMatch[0]).length - 1;
const tailMark = '`,document.head.appendChild(' + varName + ');';
const tailCount = raw.split(tailMark).length - 1;
if (headCount !== 1 || tailCount !== 1) {
  console.error(`补丁失配：开头匹配 ${headCount} 处、结尾匹配 ${tailCount} 处（均期望 1，变量名=${varName}）。`);
  process.exit(1);
}

const headNew = 'var ' + varName + ';if(typeof document<"u"){' + varName + '=document.createElement("style");' + varName + '.textContent=';
const tailNew = '`,document.head.appendChild(' + varName + ')};';
const patched = raw.replace(headMatch[0], headNew).replace(tailMark, tailNew);
writeFileSync(target, patched);
console.log(`UMD 样式注入守卫已应用（变量 ${varName}，2 处）：Node require 安全，浏览器样式注入不受影响。`);
