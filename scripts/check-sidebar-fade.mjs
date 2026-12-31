#!/usr/bin/env node
/**
 * 宿主侧栏渐隐类名回归守卫（只读）。
 *
 * 背景：DSH 0.3.0-rc.5 把 SidebarRoot 的滚动渐隐类名从 `_fade` 改成了 `_scrollFade`。
 * 插件只按 CSS Modules 的本地名后缀匹配；旧规则仍写着 `_fade` 时不会报任何错，
 * 但侧栏半透明后底部会重新出现一截「透明 → 侧栏实色」的灰黑渐隐带。
 *
 * 这个脚本直接读当前 DSH 安装里的 `dsh-client-ui-sidebar` 类表，确认 SidebarRoot
 * 实际的 `scrollFade` 类名，再核对 `bootCss()` 渲染结果里确实有对应的清底规则。
 * 这样宿主下次再改这个本地名时，升级检查会当场点名，而不是等肉眼发现。
 *
 * 用法（DSH 内运行时 `DSH_INSTALL_DIR` 已自动设置）：
 *   node scripts/check-sidebar-fade.mjs
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { compareCssParity } from './check-css-parity.mjs';

const installDir = process.env.DSH_INSTALL_DIR || '';
if (!installDir) {
  console.log('… 跳过：未设置 DSH_INSTALL_DIR，无法读取当前 DSH 的 SidebarRoot 类表');
  process.exit(0);
}

const sidebarBundle = join(
  installDir,
  'node_modules',
  '@deepseek-ai',
  'dsh-client-ui-sidebar',
  'lib',
  'client.js',
);
if (!existsSync(sidebarBundle)) {
  console.log('… 跳过：当前 DSH 安装里没有 dsh-client-ui-sidebar/lib/client.js');
  process.exit(0);
}

const source = readFileSync(sidebarBundle, 'utf8');
const classMap = source.match(/var SidebarRoot_module_css_default=(\{[^}]*\})/);
if (!classMap) {
  console.error('✗ 找不到 SidebarRoot 的 CSS Modules 类表（宿主结构可能已变）');
  process.exit(1);
}

const entry = classMap[1].match(/(?:"|')?scrollFade(?:"|')?\s*:\s*`([^`]+)`/);
if (!entry) {
  console.error('✗ SidebarRoot 类表里没有 scrollFade（宿主可能又改名了，请重新核对渐隐遮罩选择器）');
  process.exit(1);
}

const hostClass = entry[1];
const underscore = hostClass.lastIndexOf('_');
const localName = underscore >= 0 ? hostClass.slice(underscore + 1) : hostClass;
const selector = `[class*="_sidebarCol"] [class*="_${localName}"]`;
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let css;
try {
  css = compareCssParity().host;
} catch (error) {
  console.error(`✗ 无法生成 bootCss()：${error.message}`);
  process.exit(1);
}

const cleared = new RegExp(
  `:root ${escapeRegExp(selector)}[^{}]*\\{[^{}]*background:transparent!important;`,
).test(css);
if (!cleared) {
  console.error(`✗ 当前宿主 SidebarRoot.scrollFade = ${hostClass}`);
  console.error(`  但 bootCss() 里没有清底规则：${selector}`);
  process.exit(1);
}

if (!css.includes(':root [class*="_sidebarCol"] [class*="_fade"]')) {
  console.error('✗ 旧版侧栏渐隐选择器 _fade 的兼容清底规则丢失');
  process.exit(1);
}

console.log(`✓ 当前宿主 SidebarRoot.scrollFade = ${hostClass}，主题已覆盖 ${selector} 并清成 transparent`);
console.log('✓ 旧版 _fade 的兼容清底规则仍在');
