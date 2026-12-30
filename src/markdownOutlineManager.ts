// Markdown Outline Manager
// Markdown 大纲管理模块
// 功能: 将 .md 文档的标题大纲映射到大纲面板，并支持双向同步、聚焦与按块排序
// 说明: 大纲数据直接来自 Obsidian 原生 metadataCache.headings，文档为唯一数据源

import { App, MarkdownView, Notice, TFile } from 'obsidian';
import type ExcalidrawOutlinePlugin from '../main';

export interface MarkdownOutlineElement {
    id: string;
    text: string;
    level: number;
    type: 'heading';
    isMarkdown: true;
    filePath: string;
    startOffset: number;
    line: number;
    position: { x: number; y: number };
    parentId: string | null;
    childrenIds: string[];
    isExpanded: boolean;
    weExpanded: boolean;
    // 稳定的展开状态键，避免标题序号变化导致状态错位
    expandKey?: string;
}

export class MarkdownOutlineManager {
    private static app: App;
    private static plugin: ExcalidrawOutlinePlugin | null = null;

    // 展开/折叠状态，key 为 "文件路径|标题ID"
    private static expandState: Map<string, boolean> = new Map();

    static init(app: App, plugin: ExcalidrawOutlinePlugin): void {
        MarkdownOutlineManager.app = app;
        MarkdownOutlineManager.plugin = plugin;
        // 从插件数据中恢复展开/折叠状态
        const savedState = plugin.settings.markdownExpandState || {};
        MarkdownOutlineManager.expandState = new Map(Object.entries(savedState));
    }

    /**
     * 将展开/折叠状态持久化到 data.json
     */
    private static persistExpandState(): void {
        const plugin = MarkdownOutlineManager.plugin;
        if (!plugin) return;
        plugin.settings.markdownExpandState = Object.fromEntries(MarkdownOutlineManager.expandState);
        plugin.saveSettings();
    }

    static cleanup(): void {
        MarkdownOutlineManager.expandState.clear();
    }
    
    /**
     * 清空展开/折叠状态缓存（用于重置插件）
     */
    static resetExpandState(): void {
        MarkdownOutlineManager.expandState.clear();
        if (MarkdownOutlineManager.plugin) {
            MarkdownOutlineManager.plugin.settings.markdownExpandState = {};
        }
    }

    /**
     * 当前活动文件是否为普通 Markdown 文档（非 Excalidraw 文档）
     */
    static isActiveMarkdownFile(): boolean {
        const file = MarkdownOutlineManager.getActiveMarkdownFile();
        return file !== null;
    }

    static getActiveMarkdownFile(): TFile | null {
        if (!MarkdownOutlineManager.app) {
            return null;
        }
        const activeFile = MarkdownOutlineManager.app.workspace.getActiveFile();
        if (!activeFile) {
            return null;
        }
        if (activeFile.extension !== 'md' || activeFile.name.includes('.excalidraw')) {
            return null;
        }
        return activeFile;
    }

    static getActiveMarkdownView(): MarkdownView | null {
        if (!MarkdownOutlineManager.app) {
            return null;
        }
        const view = MarkdownOutlineManager.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view || !view.file) {
            return null;
        }
        if (view.file.extension !== 'md' || view.file.name.includes('.excalidraw')) {
            return null;
        }
        return view;
    }

    /**
     * 从 metadataCache 读取当前文档标题，构建大纲数据
     */
    static getOutlineData(): { elements: MarkdownOutlineElement[] } {
        const file = MarkdownOutlineManager.getActiveMarkdownFile();
        if (!file) {
            return { elements: [] };
        }

        const cache = MarkdownOutlineManager.app.metadataCache.getFileCache(file);
        const headings = cache && cache.headings ? cache.headings : [];

        // 使用“层级 + 标题文本 + 同名序号”作为稳定标识，避免插入/删除标题后序号变化导致状态错位
        const signatureCounts = new Map<string, number>();
        const elements: MarkdownOutlineElement[] = headings.map((heading, index) => {
            const id = `md-h-${index}`;
            const level = Math.min(6, Math.max(1, heading.level));
            const signature = `${level}|${heading.heading}`;
            const occurrence = signatureCounts.get(signature) || 0;
            signatureCounts.set(signature, occurrence + 1);
            const expandKey = MarkdownOutlineManager.getExpandKey(file.path, `${signature}|${occurrence}`);
            const isExpanded = MarkdownOutlineManager.expandState.has(expandKey)
                ? MarkdownOutlineManager.expandState.get(expandKey) as boolean
                : true;

            return {
                id,
                text: heading.heading,
                level,
                type: 'heading' as const,
                isMarkdown: true as const,
                filePath: file.path,
                startOffset: heading.position.start.offset,
                line: heading.position.start.line,
                position: { x: 0, y: 0 },
                parentId: null,
                childrenIds: [],
                isExpanded,
                weExpanded: true,
                expandKey
            };
        });

        MarkdownOutlineManager.buildTree(elements);

        const hasExpanded = elements.some(el => el.childrenIds.length > 0 && el.isExpanded);
        elements.forEach(el => { el.weExpanded = hasExpanded; });

        return { elements };
    }

    static getElementById(elementId: string): MarkdownOutlineElement | null {
        const data = MarkdownOutlineManager.getOutlineData();
        return data.elements.find(el => el.id === elementId) || null;
    }

    /**
     * 根据标题层级构建父子关系（与 Obsidian 原生大纲一致）
     */
    private static buildTree(elements: MarkdownOutlineElement[]): void {
        const stack: MarkdownOutlineElement[] = [];

        elements.forEach(el => {
            el.parentId = null;
            el.childrenIds = [];
        });

        elements.forEach(el => {
            while (stack.length > 0 && stack[stack.length - 1].level >= el.level) {
                stack.pop();
            }
            const parent = stack.length > 0 ? stack[stack.length - 1] : null;
            if (parent) {
                el.parentId = parent.id;
                parent.childrenIds.push(el.id);
            }
            stack.push(el);
        });
    }

    private static getExpandKey(filePath: string, elementId: string): string {
        return `${filePath}|${elementId}`;
    }

    /**
     * 聚焦到 Markdown 文档中对应标题（参考 Obsidian 原生大纲）
     */
    static focusHeading(element: MarkdownOutlineElement): void {
        const file = MarkdownOutlineManager.app.vault.getAbstractFileByPath(element.filePath);
        if (!(file instanceof TFile)) {
            new Notice('未找到对应的 Markdown 文件', 2000);
            return;
        }

        const view = MarkdownOutlineManager.getActiveMarkdownView();
        if (view && view.file && view.file.path === element.filePath) {
            let line = element.line;
            try {
                const pos = view.editor.offsetToPos(element.startOffset);
                line = pos.line;
            } catch (e) {
                // 使用缓存中的行号
            }

            try {
                (view as any).setEphemeralState({ line });
            } catch (e) {
                // 阅读模式下可能不可用，继续使用编辑器方法
            }

            try {
                view.editor.setCursor({ line, ch: 0 });
                view.editor.scrollIntoView({
                    from: { line, ch: 0 },
                    to: { line, ch: 0 }
                }, true);
            } catch (e) {
                console.error('[Excalidraw大纲插件] 聚焦 Markdown 标题失败:', e);
            }
            return;
        }

        // 当前没有对应的 Markdown 视图时，打开文件并定位
        try {
            const leaf = MarkdownOutlineManager.app.workspace.getLeaf(false);
            leaf.openFile(file, { eState: { line: element.line } });
        } catch (e) {
            console.error('[Excalidraw大纲插件] 打开 Markdown 文件失败:', e);
            new Notice('聚焦标题失败，请重试', 2000);
        }
    }

    /**
     * 修改标题文本
     */
    static updateHeadingText(elementId: string, newText: string): boolean {
        const view = MarkdownOutlineManager.getActiveMarkdownView();
        const element = MarkdownOutlineManager.getElementById(elementId);
        if (!view || !element) {
            return false;
        }

        const editor = (view as any).editor;
        if (!editor) {
            new Notice('请切换回编辑模式后再修改标题', 2000);
            return false;
        }

        const resolved = MarkdownOutlineManager.resolveHeadingLine(editor, element);
        if (!resolved) {
            new Notice('未找到对应标题行，请稍后重试', 2000);
            return false;
        }

        const text = newText.trim();
        if (!text) {
            return false;
        }

        const newLine = `${'#'.repeat(element.level)} ${text}`;
        editor.replaceRange(
            newLine,
            { line: resolved.line, ch: 0 },
            { line: resolved.line, ch: resolved.lineText.length }
        );
        return true;
    }

    /**
     * 修改标题层级
     */
    static updateHeadingLevel(elementId: string, newLevel: number): boolean {
        const view = MarkdownOutlineManager.getActiveMarkdownView();
        const element = MarkdownOutlineManager.getElementById(elementId);
        if (!view || !element) {
            return false;
        }

        const editor = (view as any).editor;
        if (!editor) {
            new Notice('请切换回编辑模式后再修改标题层级', 2000);
            return false;
        }

        const level = Math.min(6, Math.max(1, newLevel));
        const resolved = MarkdownOutlineManager.resolveHeadingLine(editor, element);
        if (!resolved) {
            new Notice('未找到对应标题行，请稍后重试', 2000);
            return false;
        }

        const match = /^(#{1,6})(\s+)/.exec(resolved.lineText);
        const rest = match
            ? resolved.lineText.substring(match[1].length)
            : ` ${resolved.lineText}`;
        const newLine = `${'#'.repeat(level)}${rest}`;

        editor.replaceRange(
            newLine,
            { line: resolved.line, ch: 0 },
            { line: resolved.line, ch: resolved.lineText.length }
        );
        return true;
    }

    static toggleExpand(elementId: string): void {
        const file = MarkdownOutlineManager.getActiveMarkdownFile();
        if (!file) {
            return;
        }
        const element = MarkdownOutlineManager.getElementById(elementId);
        if (!element) {
            return;
        }
        const key = element.expandKey || MarkdownOutlineManager.getExpandKey(file.path, elementId);
        MarkdownOutlineManager.expandState.set(key, !element.isExpanded);
        MarkdownOutlineManager.persistExpandState();
    }

    static setAllExpanded(expanded: boolean): void {
        const file = MarkdownOutlineManager.getActiveMarkdownFile();
        if (!file) {
            return;
        }
        const data = MarkdownOutlineManager.getOutlineData();
        data.elements.forEach(el => {
            const key = el.expandKey || MarkdownOutlineManager.getExpandKey(file.path, el.id);
            MarkdownOutlineManager.expandState.set(key, expanded);
        });
        MarkdownOutlineManager.persistExpandState();
    }

    /**
     * 根据面板拖拽后的可见顺序重排文档。
     * 落点规则与 Obsidian 原生大纲一致：把标题块移动到目标标题之前；
     * 若拖到可见列表末尾，则移动到文档末尾，不限制必须停留在原父级或同级标题之间。
     */
    static async reorder(newVisibleOrder: string[], draggedId?: string): Promise<void> {
        if (!newVisibleOrder || newVisibleOrder.length === 0 || !draggedId) {
            throw new Error('拖拽排序参数不完整');
        }

        const elements = MarkdownOutlineManager.getOutlineData().elements;
        const draggedIndex = elements.findIndex(el => el.id === draggedId);
        if (draggedIndex < 0) {
            return;
        }

        const text = await MarkdownOutlineManager.readText();
        if (!MarkdownOutlineManager.offsetsLookValid(text, elements)) {
            throw new Error('文档内容正在更新，请稍后重试');
        }

        const elementIndexes = new Map<string, number>();
        elements.forEach((el, index) => elementIndexes.set(el.id, index));

        const blockEndIndex = MarkdownOutlineManager.getBlockEndIndex(elements, draggedIndex);
        const draggedPosition = newVisibleOrder.indexOf(draggedId);
        if (draggedPosition < 0) {
            return;
        }

        // 面板只移动了被拖拽行，其后代行仍可能留在原位置。
        // 跳过整个被拖拽子树，第一个后续条目就是原生 before 落点。
        let targetId: string | null = null;
        for (let i = draggedPosition + 1; i < newVisibleOrder.length; i++) {
            const candidateId = newVisibleOrder[i];
            const candidateIndex = elementIndexes.get(candidateId);
            if (candidateIndex === undefined) {
                continue;
            }
            if (candidateIndex >= draggedIndex && candidateIndex < blockEndIndex) {
                continue;
            }
            targetId = candidateId;
            break;
        }

        await MarkdownOutlineManager.moveHeadingBlock(elements, text, draggedId, targetId);
    }

    /**
     * 标题块结束位置：下一个层级不高于当前标题的标题索引。
     * 与原生大纲 drop 处理中的 for(l=o+1; n[l].level>i.level; l++) 一致。
     */
    private static getBlockEndIndex(
        elements: MarkdownOutlineElement[],
        headingIndex: number
    ): number {
        const level = elements[headingIndex].level;
        let index = headingIndex + 1;
        while (index < elements.length && elements[index].level > level) {
            index++;
        }
        return index;
    }

    /**
     * 移植 Obsidian 原生大纲的文本块移动算法。
     * targetId 为 null 时表示移动到文档末尾；标题层级本身不被修改。
     */
    private static async moveHeadingBlock(
        elements: MarkdownOutlineElement[],
        text: string,
        draggedId: string,
        targetId: string | null
    ): Promise<void> {
        const draggedIndex = elements.findIndex(el => el.id === draggedId);
        if (draggedIndex < 0) {
            return;
        }

        const targetIndex = targetId === null
            ? -1
            : elements.findIndex(el => el.id === targetId);
        if (targetId !== null && targetIndex < 0) {
            return;
        }

        const dragged = elements[draggedIndex];
        const blockEndIndex = MarkdownOutlineManager.getBlockEndIndex(elements, draggedIndex);
        const startOffset = dragged.startOffset;
        let blockEndOffset = blockEndIndex < elements.length
            ? elements[blockEndIndex].startOffset
            : -1;
        let targetOffset = targetIndex >= 0
            ? elements[targetIndex].startOffset
            : -1;

        // 原生实现用 max(...)+1 作为“文档末尾”的临时哨兵，
        // 并在落点位于被拖拽块内部（含原位置）时直接取消移动。
        const sentinel = Math.max(startOffset, blockEndOffset, targetOffset) + 1;
        const comparableBlockEnd = blockEndOffset === -1 ? sentinel : blockEndOffset;
        const comparableTarget = targetOffset === -1 ? sentinel : targetOffset;
        if (comparableTarget >= startOffset && comparableTarget <= comparableBlockEnd) {
            return;
        }

        if (blockEndOffset === -1) {
            blockEndOffset = text.length;
        }
        if (targetOffset === -1) {
            targetOffset = text.length;
        }

        const movingText = MarkdownOutlineManager.ensureTrailingBlankLine(
            text.substring(startOffset, blockEndOffset)
        );

        let newText: string;
        if (targetOffset < startOffset) {
            newText = MarkdownOutlineManager.ensureTrailingBlankLine(text.substring(0, targetOffset))
                + movingText
                + text.substring(targetOffset, startOffset)
                + text.substring(blockEndOffset);
        } else {
            newText = text.substring(0, startOffset)
                + MarkdownOutlineManager.ensureTrailingBlankLine(text.substring(blockEndOffset, targetOffset))
                + movingText
                + text.substring(targetOffset);
        }

        if (newText !== text) {
            await MarkdownOutlineManager.applyText(newText);
        }
    }

    /**
     * 原生 lQ：确保文本末尾至少有一个空行（两个换行符）。
     */
    private static ensureTrailingBlankLine(text: string): string {
        const endsWithNewline = text.charAt(text.length - 1) === '\n';
        const endsWithBlankLine = text.charAt(text.length - 2) === '\n';
        if (endsWithNewline) {
            return endsWithBlankLine ? text : `${text}\n`;
        }
        return `${text}\n\n`;
    }

    /**
     * 上移/下移整个标题块（包含所有次级标题和正文内容）
     */
    static async moveBlock(elementId: string, direction: number): Promise<void> {
        const elements = MarkdownOutlineManager.getOutlineData().elements;
        const draggedIndex = elements.findIndex(el => el.id === elementId);
        if (draggedIndex < 0 || direction === 0) {
            return;
        }

        let targetId: string | null = null;
        if (direction < 0) {
            // 上移：越过前一个同级块；若前面是父级，则允许直接越过父级。
            let previousIndex = draggedIndex - 1;
            while (previousIndex >= 0 && elements[previousIndex].level > elements[draggedIndex].level) {
                previousIndex--;
            }
            if (previousIndex < 0) {
                return;
            }
            targetId = elements[previousIndex].id;
        } else {
            // 下移：越过下一个同级或更高层级标题的整个文本块。
            const nextBlockIndex = MarkdownOutlineManager.getBlockEndIndex(elements, draggedIndex);
            if (nextBlockIndex >= elements.length) {
                return;
            }
            const targetIndex = MarkdownOutlineManager.getBlockEndIndex(elements, nextBlockIndex);
            targetId = targetIndex < elements.length ? elements[targetIndex].id : null;
        }

        const text = await MarkdownOutlineManager.readText();
        if (!MarkdownOutlineManager.offsetsLookValid(text, elements)) {
            throw new Error('文档内容正在更新，请稍后重试');
        }

        await MarkdownOutlineManager.moveHeadingBlock(elements, text, elementId, targetId);
    }

    /**
     * 校验 metadataCache 中的偏移量与当前文本一致
     */
    private static offsetsLookValid(text: string, elements: MarkdownOutlineElement[]): boolean {
        return elements.every(el => {
            if (el.startOffset < 0 || el.startOffset >= text.length) {
                return false;
            }
            return text.charAt(el.startOffset) === '#';
        });
    }

    private static async readText(): Promise<string> {
        const view = MarkdownOutlineManager.getActiveMarkdownView();
        const editor = view ? (view as any).editor : null;
        if (editor) {
            return editor.getValue();
        }
        const file = MarkdownOutlineManager.getActiveMarkdownFile();
        if (!file) {
            return '';
        }
        return await MarkdownOutlineManager.app.vault.read(file);
    }

    private static async applyText(newText: string): Promise<void> {
        const view = MarkdownOutlineManager.getActiveMarkdownView();
        const editor = view ? (view as any).editor : null;
        if (editor) {
            editor.setValue(newText);
            return;
        }
        const file = MarkdownOutlineManager.getActiveMarkdownFile();
        if (file) {
            await MarkdownOutlineManager.app.vault.modify(file, newText);
        }
    }

    /**
     * 定位标题所在行（优先使用 offset，失败时回退到缓存行号）
     */
    private static resolveHeadingLine(
        editor: any,
        element: MarkdownOutlineElement
    ): { line: number; lineText: string } | null {
        const candidates: number[] = [];

        try {
            const pos = editor.offsetToPos(element.startOffset);
            candidates.push(pos.line);
        } catch (e) {
            // 忽略，使用行号回退
        }
        candidates.push(element.line);

        for (const line of candidates) {
            if (line < 0 || line >= editor.lineCount()) {
                continue;
            }
            const lineText = editor.getLine(line) || '';
            if (/^\s*#{1,6}\s/.test(lineText)) {
                return { line, lineText };
            }
        }

        // 在缓存行号附近查找文本匹配的标题行
        const start = Math.max(0, element.line - 3);
        const end = Math.min(editor.lineCount() - 1, element.line + 3);
        for (let line = start; line <= end; line++) {
            const lineText = editor.getLine(line) || '';
            const match = /^\s*#{1,6}\s+(.*)$/.exec(lineText);
            if (match && match[1].trim() === element.text.trim()) {
                return { line, lineText };
            }
        }

        return null;
    }
}
