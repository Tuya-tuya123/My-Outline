import { App, Notice, TFile } from 'obsidian';
import { OutlinePanelManager } from './outlinePanel';
import { ExcalidrawInteraction } from './excalidrawInteraction';
import { MarkdownOutlineManager } from './markdownOutlineManager';
import type ExcalidrawOutlinePlugin from '../main';

// 搜索范围：当前文件 / 全部文件
export type OutlineSearchScope = 'current' | 'all';

// 跨文件搜索结果
// kind 用于区分数据来源：Excalidraw 画布条目存放在 data.json，Markdown 条目来自 metadataCache
interface OutlineSearchResult {
    kind: 'excalidraw' | 'markdown';
    text: string;
    level: number;
    filePath: string;
    fileName: string;
    // Excalidraw 元素 ID，用于聚焦画布元素
    elementId?: string;
    // Markdown 标题所在行与起始偏移，用于聚焦标题
    line?: number;
    startOffset?: number;
}

// 结果条目上限，避免一次渲染过多 DOM
const MAX_SEARCH_RESULTS = 200;

/**
 * 大纲搜索管理类
 * 负责搜索栏（输入框 + 搜索范围下拉菜单）的创建与搜索执行：
 * - 当前文件：在面板已渲染的条目上直接过滤（复用面板的条目过滤逻辑）
 * - 全部文件：检索插件数据文件 data.json 中保存的全部大纲数据，点击结果可跳转到对应文件
 */
export class OutlineSearchManager {
    private static app: App;
    private static plugin: ExcalidrawOutlinePlugin;
    // 当前搜索关键字，面板内容重建后用于恢复过滤结果
    private static searchTerm = '';
    // 搜索范围菜单，用于点击外部时关闭
    private static scopeMenu: HTMLElement | null = null;

    static init(app: App, plugin: ExcalidrawOutlinePlugin) {
        OutlineSearchManager.app = app;
        OutlineSearchManager.plugin = plugin;
    }

    // 创建搜索栏：输入框与搜索范围触发器同一行
    static createSearchBar(): HTMLElement {
        // 每次打开面板都从空关键字开始，搜索范围沿用上次选择
        OutlineSearchManager.searchTerm = '';
        OutlineSearchManager.closeScopeMenu();

        const container = document.createElement('div');
        container.className = 'ex-outline-search';

        const searchInput = document.createElement('input');
        searchInput.placeholder = '搜索大纲条目...';
        searchInput.addEventListener('input', (e) => {
            OutlineSearchManager.searchTerm = (e.target as HTMLInputElement).value;
            OutlineSearchManager.applyFilter();
        });
        container.appendChild(searchInput);

        // 搜索范围触发器
        // 这里不用原生 select：移动端 select 的字号与高度会被系统样式放大，弹出选项菜单的宽度也不受控
        const scopeTrigger = document.createElement('div');
        scopeTrigger.className = 'ex-outline-search-scope';
        scopeTrigger.setText(OutlineSearchManager.getScopeLabel());
        scopeTrigger.addEventListener('click', (e) => {
            // 阻止冒泡，避免与关闭菜单的全局点击互相干扰
            e.stopPropagation();
            OutlineSearchManager.toggleScopeMenu(scopeTrigger);
        });
        container.appendChild(scopeTrigger);

        return container;
    }

    // 当前搜索范围的显示文本
    private static getScopeLabel(): string {
        return OutlineSearchManager.getScope() === 'all' ? '全部文件' : '当前文件';
    }

    // 打开/关闭搜索范围菜单
    private static toggleScopeMenu(trigger: HTMLElement) {
        // 已打开时再次点击则关闭
        if (OutlineSearchManager.scopeMenu) {
            OutlineSearchManager.closeScopeMenu();
            return;
        }

        const menu = document.createElement('div');
        // 复用大纲右键菜单的样式，避免重复定义
        menu.className = 'ex-outline-context-menu ex-outline-scope-menu';

        (['current', 'all'] as OutlineSearchScope[]).forEach((scope) => {
            const item = document.createElement('div');
            item.className = 'ex-outline-context-menu-item';
            item.setText(scope === 'all' ? '全部文件' : '当前文件');

            if (scope === OutlineSearchManager.getScope()) {
                item.classList.add('is-active');
            }

            item.addEventListener('click', (e) => {
                e.stopPropagation();
                OutlineSearchManager.setScope(scope);
                trigger.setText(OutlineSearchManager.getScopeLabel());
                OutlineSearchManager.closeScopeMenu();
            });

            menu.appendChild(item);
        });

        document.body.appendChild(menu);
        OutlineSearchManager.scopeMenu = menu;

        // 与触发器严格同宽（使用含小数像素的宽度），并定位到触发器正下方
        const rect = trigger.getBoundingClientRect();
        menu.style.width = `${rect.width}px`;
        menu.style.minWidth = '0';
        menu.style.left = `${rect.left}px`;
        menu.style.top = `${rect.bottom + 4}px`;

        // 延迟注册全局点击，避免本次点击立即把菜单关掉
        window.setTimeout(() => {
            // 菜单可能期间已被关闭，避免留下无效监听
            if (OutlineSearchManager.scopeMenu === menu) {
                document.addEventListener('click', OutlineSearchManager.handleDocumentClick);
            }
        }, 50);
    }

    // 关闭搜索范围菜单
    private static closeScopeMenu() {
        document.removeEventListener('click', OutlineSearchManager.handleDocumentClick);

        if (!OutlineSearchManager.scopeMenu) return;

        OutlineSearchManager.scopeMenu.remove();
        OutlineSearchManager.scopeMenu = null;
    }

    // 点击菜单外部时关闭
    private static handleDocumentClick() {
        OutlineSearchManager.closeScopeMenu();
    }

    // 获取当前搜索范围
    static getScope(): OutlineSearchScope {
        return OutlineSearchManager.plugin.settings.outlineSearchScope === 'all' ? 'all' : 'current';
    }

    // 设置搜索范围并持久化
    static setScope(scope: OutlineSearchScope) {
        OutlineSearchManager.plugin.settings.outlineSearchScope = scope;
        OutlineSearchManager.plugin.saveSettings();

        // 切换范围后需重建条目列表，再由重建流程统一应用搜索
        OutlinePanelManager.updateOutlineContent();
    }

    // 面板内容重建后恢复搜索状态
    static reapply() {
        // 当前文件模式下未输入关键字时无需处理
        if (OutlineSearchManager.getScope() === 'current' && !OutlineSearchManager.searchTerm.trim()) {
            return;
        }

        OutlineSearchManager.applyFilter();
    }

    // 按当前范围执行搜索
    static applyFilter() {
        if (OutlineSearchManager.getScope() === 'all') {
            OutlineSearchManager.renderGlobalResults();
            return;
        }

        // 当前文件：复用面板已有的条目过滤逻辑
        OutlinePanelManager.filterOutlineItems(OutlineSearchManager.searchTerm);
    }

    // 渲染全部文件的搜索结果
    private static renderGlobalResults() {
        const list = document.querySelector('#ex-outline-list') as HTMLElement | null;
        if (!list) return;

        const keyword = OutlineSearchManager.searchTerm.trim().toLowerCase();

        // 未输入关键字时给出提示，避免一次性渲染全部数据
        if (!keyword) {
            list.innerHTML = `
                <div class="ex-outline-empty">
                    搜索全部文件
                    <div class="ex-outline-hint">输入关键字后搜索全部文件的大纲条目</div>
                </div>
            `;
            return;
        }

        const results = OutlineSearchManager.collectResults(keyword);

        if (results.length === 0) {
            list.innerHTML = `
                <div class="ex-outline-empty">
                    未找到匹配的大纲条目
                    <div class="ex-outline-hint">换个关键字试试</div>
                </div>
            `;
            return;
        }

        list.innerHTML = '';
        results.forEach((result) => {
            list.appendChild(OutlineSearchManager.createResultItem(result));
        });

        // 结果数量提示
        const status = document.createElement('div');
        status.className = 'ex-outline-status';
        status.textContent = results.length >= MAX_SEARCH_RESULTS
            ? `共匹配 ${results.length} 条（仅显示前 ${MAX_SEARCH_RESULTS} 条）`
            : `共匹配 ${results.length} 条`;
        list.appendChild(status);
    }

    // 汇总全部文件的大纲条目：Excalidraw 画布条目 + Markdown 文档标题
    private static collectResults(keyword: string): OutlineSearchResult[] {
        const results: OutlineSearchResult[] = [];

        OutlineSearchManager.collectExcalidrawResults(keyword, results);
        OutlineSearchManager.collectMarkdownResults(keyword, results);

        return results;
    }

    // 从插件数据（data.json 中的 fileOutlines）检索 Excalidraw 画布的大纲条目
    private static collectExcalidrawResults(keyword: string, results: OutlineSearchResult[]) {
        const fileOutlines = OutlineSearchManager.plugin.settings.fileOutlines || {};

        Object.keys(fileOutlines).forEach((filePath) => {
            const elements = fileOutlines[filePath]?.elements || [];

            elements.forEach((element: any) => {
                if (results.length >= MAX_SEARCH_RESULTS) return;
                if (!element || typeof element.text !== 'string') return;
                if (!element.text.toLowerCase().includes(keyword)) return;

                results.push({
                    kind: 'excalidraw',
                    text: element.text,
                    level: element.level || 1,
                    filePath: filePath,
                    fileName: OutlineSearchManager.getFileName(filePath),
                    elementId: element.elementId || element.id
                });
            });
        });
    }

    // 从 metadataCache 检索全部 Markdown 文档的标题大纲
    private static collectMarkdownResults(keyword: string, results: OutlineSearchResult[]) {
        const files = OutlineSearchManager.app.vault.getMarkdownFiles();

        files.forEach((file) => {
            if (results.length >= MAX_SEARCH_RESULTS) return;
            // Excalidraw 文档的结构性标题不属于大纲，其条目已在 data.json 中检索
            if (file.name.includes('.excalidraw')) return;

            const cache = OutlineSearchManager.app.metadataCache.getFileCache(file);
            const headings = cache && cache.headings ? cache.headings : [];

            headings.forEach((heading) => {
                if (results.length >= MAX_SEARCH_RESULTS) return;
                if (!heading.heading || !heading.heading.toLowerCase().includes(keyword)) return;

                results.push({
                    kind: 'markdown',
                    text: heading.heading,
                    level: heading.level,
                    filePath: file.path,
                    fileName: OutlineSearchManager.getFileName(file.path),
                    line: heading.position.start.line,
                    startOffset: heading.position.start.offset
                });
            });
        });
    }

    // 创建一条跨文件搜索结果，复用大纲条目的基础样式
    private static createResultItem(result: OutlineSearchResult): HTMLElement {
        const item = document.createElement('div');
        item.className = 'ex-outline-item ex-outline-item-global';
        item.setAttribute('data-level', '1');

        // 占位符用于与普通条目的文本对齐
        const placeholder = document.createElement('div');
        placeholder.className = 'ex-outline-expand-placeholder';
        item.appendChild(placeholder);

        const textElement = document.createElement('div');
        textElement.className = 'ex-outline-item-text';
        textElement.textContent = result.text;
        item.appendChild(textElement);

        // 所属文件
        const fileElement = document.createElement('div');
        fileElement.className = 'ex-outline-item-file';
        fileElement.textContent = result.fileName;
        item.appendChild(fileElement);

        item.addEventListener('click', () => {
            OutlineSearchManager.openFileAndFocus(result);
        });

        return item;
    }

    // 打开搜索结果所属的文件，并聚焦到对应的大纲条目
    private static async openFileAndFocus(result: OutlineSearchResult) {
        const file = OutlineSearchManager.app.vault.getAbstractFileByPath(result.filePath);

        if (!(file instanceof TFile)) {
            new Notice('未找到对应文件：' + result.filePath);
            return;
        }

        // Markdown 标题：复用 Markdown 大纲的聚焦逻辑（目标文件未激活时会自行打开并定位行）
        if (result.kind === 'markdown') {
            MarkdownOutlineManager.focusHeading({
                text: result.text,
                level: result.level,
                filePath: result.filePath,
                line: result.line || 0,
                startOffset: result.startOffset || 0
            } as any);
            return;
        }

        // Excalidraw 画布：先打开文件，等视图加载完再聚焦元素
        await OutlineSearchManager.app.workspace.getLeaf(false).openFile(file);

        if (result.elementId) {
            await OutlineSearchManager.focusExcalidrawAfterOpen(result.elementId);
        }
    }

    // 打开文件后等待 Excalidraw 场景加载完成，再调用聚焦
    private static async focusExcalidrawAfterOpen(elementId: string) {
        const maxAttempts = 15;
        const delayMs = 200;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, delayMs));

            const view = ExcalidrawInteraction.getActiveExcalidrawView();
            const excalidrawAPI = view ? (view as any).excalidrawAPI : null;
            if (!excalidrawAPI || typeof excalidrawAPI.getSceneElements !== 'function') {
                continue;
            }

            const elements = excalidrawAPI.getSceneElements();
            if (Array.isArray(elements) && elements.some((el: any) => el && el.id === elementId)) {
                OutlineSearchManager.plugin.focusExcalidrawElement(elementId);
                return;
            }
        }

        new Notice('已打开文件，但未能定位到对应元素', 2000);
    }

    // 由文件路径取显示用的文件名（与面板标题栏的显示规则保持一致）
    private static getFileName(filePath: string): string {
        const name = filePath.split('/').pop() || filePath;
        return name.replace(/\.excalidraw\.md$/, '').replace(/\.md$/, '');
    }
}
