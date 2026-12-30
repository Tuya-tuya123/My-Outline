import { App, Notice } from 'obsidian';
import { TreeManager } from './treeManager';
import { DataManager } from './dataManager';
import { OutlineItemManager } from './outlineItemManager';
import { MarkdownOutlineManager } from './markdownOutlineManager';
import { TooltipManager } from './tooltipManager';
import type ExcalidrawOutlinePlugin from '../main';

/**
 * 大纲面板管理类
 * 负责创建、管理和更新大纲面板
 */
export class OutlinePanelManager {
    private static app: App;
    private static plugin: ExcalidrawOutlinePlugin;
    private static outlinePanel: HTMLElement | null = null;
    // 滚动位置恢复状态，避免程序化滚动被当成用户滚动而写入设置
    private static scrollRestoreFrame: number | null = null;
    private static isApplyingScrollPosition = false;
    private static scrollSaveTimer: number | null = null;
    
    /**
     * 初始化大纲面板管理器
     * @param app Obsidian App实例
     * @param plugin 插件实例
     */
    static init(app: App, plugin: ExcalidrawOutlinePlugin) {
        OutlinePanelManager.app = app;
        OutlinePanelManager.plugin = plugin;
    }
    
    /**
     * 清理资源
     */
    static cleanup() {
        OutlinePanelManager.removeOutlinePanel();
    }
    
    /**
     * 获取当前大纲面板
     */
    static getOutlinePanel(): HTMLElement | null {
        return OutlinePanelManager.outlinePanel;
    }
    
    static toggleOutlinePanel() {

        
        // 检查面板是否已存在
        const existingPanel = document.getElementById('ex-outline-panel');
        if (existingPanel) {
            // 关闭面板
            OutlinePanelManager.removeOutlinePanel();
        } else {
            // 打开面板
            OutlinePanelManager.createOutlinePanel();
        }
    }

    // 创建大纲面板
    static createOutlinePanel() {

        
        // 检查是否已存在
        if (OutlinePanelManager.outlinePanel) {

            return;
        }
        
        // 创建面板元素
        OutlinePanelManager.outlinePanel = document.createElement('div');
        OutlinePanelManager.outlinePanel.id = 'ex-outline-panel';
        
        // 设置位置和尺寸
        const pos = OutlinePanelManager.plugin.settings.outlinePanelPosition;
        OutlinePanelManager.outlinePanel.style.left = `${pos.x}px`;
        OutlinePanelManager.outlinePanel.style.top = `${pos.y}px`;
        OutlinePanelManager.outlinePanel.style.width = `${pos.width}px`;
        OutlinePanelManager.outlinePanel.style.height = `${pos.height}px`;
        
        // 创建面板头部
        const panelHeader = document.createElement('div');
        
        const panelTitle = document.createElement('h3');
        panelTitle.textContent = '大纲面板';
        
        // 添加当前文件名显示
        const currentFileName = document.createElement('div');
        currentFileName.className = 'ex-outline-current-file';
        const activeFile = OutlinePanelManager.app.workspace.getActiveFile();
        const displayFileName = activeFile
            ? (activeFile.name.includes('.excalidraw') ? activeFile.name.replace('.excalidraw.md', '') : activeFile.basename)
            : '未选择文件';
        currentFileName.textContent = `当前文件：${displayFileName}`;
        
        // 添加全局展开/折叠按钮
        const toggleExpandButton = document.createElement('div');
        toggleExpandButton.className = 'ex-outline-toggle-expand';
        // 提示文本随按钮状态变化：展开状态提示折叠，折叠状态提示展开
        TooltipManager.attach(toggleExpandButton, () =>
            toggleExpandButton.dataset.expanded === 'true' ? '折叠所有大纲条目' : '展开所有大纲条目'
        );
        
        // 获取保存的全局展开/折叠状态，仅用于初始图标；条目的实际展开状态由持久化数据决定
        const isExpanded = OutlinePanelManager.plugin.settings.isAllExpanded;
        
        // 设置初始图标与状态标记
        toggleExpandButton.dataset.expanded = isExpanded ? 'true' : 'false';
        toggleExpandButton.innerHTML = isExpanded ? '▼' : '▶';
        
        // 添加展开/折叠切换功能
        // 点击行为由当前同步后的按钮状态决定：展开状态则折叠全部，折叠状态则展开全部
        const toggleExpand = () => {
            if (toggleExpandButton.dataset.expanded === 'true') {
                OutlineItemManager.collapseAllOutlineItems();
            } else {
                OutlineItemManager.expandAllOutlineItems();
            }
        };
        
        // 添加点击事件支持
        toggleExpandButton.addEventListener('click', toggleExpand);
        
        // 添加触摸事件支持，提高移动设备响应性
        toggleExpandButton.addEventListener('touchstart', (e) => {
            // 阻止默认行为，防止页面滚动
            e.preventDefault();
            toggleExpand();
        });
        
        // 添加鼠标事件支持，确保蓝牙鼠标在移动设备上也能显示悬停效果
        toggleExpandButton.addEventListener('mouseenter', () => {
            toggleExpandButton.classList.add('touch-hover');
        });
        
        toggleExpandButton.addEventListener('mouseleave', () => {
            toggleExpandButton.classList.remove('touch-hover');
        });
        
        const closeButton = document.createElement('div');
        closeButton.innerHTML = '&times;';
        closeButton.className = 'ex-outline-panel-close';
        TooltipManager.attach(closeButton, '关闭大纲面板');
        
        // 添加关闭按钮的点击事件
        const handleCloseClick = () => {
            OutlinePanelManager.removeOutlinePanel();
        };
        
        closeButton.addEventListener('click', handleCloseClick);
        
        // 添加触控事件支持，提高移动设备响应性
        closeButton.addEventListener('touchstart', (e) => {
            // 阻止默认行为，防止页面滚动
            e.preventDefault();
            handleCloseClick();
        });
        
        // 添加鼠标事件支持，确保蓝牙鼠标在移动设备上也能显示悬停效果
        closeButton.addEventListener('mouseenter', () => {
            closeButton.classList.add('touch-hover');
        });
        
        closeButton.addEventListener('mouseleave', () => {
            closeButton.classList.remove('touch-hover');
        });
        
        // 显示当前文件和路径信息
        const headerContent = document.createElement('div');
        headerContent.className = 'ex-outline-header-content';
        headerContent.appendChild(panelTitle);
        headerContent.appendChild(currentFileName);
        
        panelHeader.appendChild(headerContent);
        panelHeader.appendChild(toggleExpandButton);
        panelHeader.appendChild(closeButton);
        
        // 创建操作工具栏
        const toolbar = document.createElement('div');
        toolbar.className = 'ex-outline-toolbar';
        
        // 移除原来的展开/折叠按钮，只保留其他工具栏元素
        
        // 创建搜索框
        const searchContainer = document.createElement('div');
        searchContainer.className = 'ex-outline-search';
        const searchInput = document.createElement('input');
        searchInput.placeholder = '搜索大纲条目...';
        searchInput.addEventListener('input', (e) => {
            const searchTerm = (e.target as HTMLInputElement).value;
            OutlinePanelManager.filterOutlineItems(searchTerm);
        });
        searchContainer.appendChild(searchInput);
        
        // 创建面板内容区域
        const contentContainer = document.createElement('div');
        contentContainer.id = 'outline-content-container';
        
        // 创建大纲列表
        const outlineList = document.createElement('div');
        outlineList.id = 'ex-outline-list';
        
        contentContainer.appendChild(outlineList);
        
        // 组装面板
        OutlinePanelManager.outlinePanel.appendChild(panelHeader);
        OutlinePanelManager.outlinePanel.appendChild(searchContainer);
        OutlinePanelManager.outlinePanel.appendChild(contentContainer);
        
        // 添加到文档
        document.body.appendChild(OutlinePanelManager.outlinePanel);
        
        // 添加拖拽功能
        OutlinePanelManager.addPanelDrag();
        
        // 添加调整大小功能
        OutlinePanelManager.addPanelResize();
        
        // 更新大纲内容
        OutlinePanelManager.updateOutlineContent();
        
        // 恢复上次的垂直滚动位置（实际滚动容器是 #outline-content-container）
        OutlinePanelManager.restoreScrollPosition(
            OutlinePanelManager.plugin.settings.outlineScrollTop || 0
        );
        
        // 监听滚动并持久化位置（防抖，避免频繁写入 data.json）
        contentContainer.addEventListener('scroll', () => {
            // 程序化恢复滚动位置时不写入，避免旧值覆盖新值
            if (OutlinePanelManager.isApplyingScrollPosition) return;
            if (OutlinePanelManager.scrollSaveTimer !== null) {
                window.clearTimeout(OutlinePanelManager.scrollSaveTimer);
            }
            OutlinePanelManager.scrollSaveTimer = window.setTimeout(() => {
                OutlinePanelManager.scrollSaveTimer = null;
                OutlinePanelManager.plugin.settings.outlineScrollTop = contentContainer.scrollTop;
                OutlinePanelManager.plugin.saveSettings();
            }, 200);
        }, { passive: true });

    }
    
    /**
     * 获取真正的滚动容器
     */
    private static getScrollContainer(): HTMLElement | null {
        if (!OutlinePanelManager.outlinePanel) return null;
        return OutlinePanelManager.outlinePanel.querySelector('#outline-content-container') as HTMLElement | null;
    }
    
    /**
     * 恢复滚动位置，等待布局稳定后再应用一次，并临时关闭平滑滚动
     */
    private static restoreScrollPosition(scrollTop: number) {
        const container = OutlinePanelManager.getScrollContainer();
        if (!container) return;
        
        if (OutlinePanelManager.scrollRestoreFrame !== null) {
            window.cancelAnimationFrame(OutlinePanelManager.scrollRestoreFrame);
        }
        
        OutlinePanelManager.isApplyingScrollPosition = true;
        const originalBehavior = container.style.scrollBehavior;
        container.style.scrollBehavior = 'auto';
        container.scrollTop = scrollTop;
        
        OutlinePanelManager.scrollRestoreFrame = window.requestAnimationFrame(() => {
            container.scrollTop = scrollTop;
            OutlinePanelManager.scrollRestoreFrame = window.requestAnimationFrame(() => {
                OutlinePanelManager.scrollRestoreFrame = null;
                container.style.scrollBehavior = originalBehavior;
                OutlinePanelManager.isApplyingScrollPosition = false;
            });
        });
    }
    
    // 添加面板调整大小功能
    static addPanelResize() {
        if (!OutlinePanelManager.outlinePanel) return;
        
        // 创建右下角调整大小的控制柄
        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'ex-outline-resize-handle ex-outline-resize-se';
        
        // 使用SVG创建弧形线段
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('viewBox', '0 0 16 16');
        
        // 创建弧形路径
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        // 使用二次贝塞尔曲线创建平滑的弧形线段，与面板圆角匹配
        path.setAttribute('d', 'M12,4 Q12,12 4,12');
        
        OutlinePanelManager.outlinePanel.appendChild(resizeHandle);
        
        // 添加调整大小事件
        OutlinePanelManager.addResizeEvents(resizeHandle);
        
        resizeHandle.appendChild(svg);
        svg.appendChild(path);
    }
    
    // 添加调整大小的事件处理
    static addResizeEvents(handle: HTMLElement) {
        if (!OutlinePanelManager.outlinePanel) return;
        
        let isResizing = false;
        let startX = 0;
        let startY = 0;
        let startWidth = 0;
        let startHeight = 0;
        
        // 鼠标事件处理函数
        const handleMouseDown = (e: MouseEvent) => {
            isResizing = true;
            startX = e.clientX;
            startY = e.clientY;
            startWidth = OutlinePanelManager.outlinePanel!.offsetWidth;
            startHeight = OutlinePanelManager.outlinePanel!.offsetHeight;
            
            // 阻止默认行为和事件冒泡
            e.preventDefault();
            e.stopPropagation();
        };
        
        const handleMouseMove = (e: MouseEvent) => {
            if (!isResizing || !OutlinePanelManager.outlinePanel) return;
            
            const deltaX = e.clientX - startX;
            const deltaY = e.clientY - startY;
            
            let newWidth = startWidth + deltaX;
            let newHeight = startHeight + deltaY;
            
            // 确保最小尺寸
            const minWidth = 280;
            const minHeight = 200;
            
            if (newWidth < minWidth) {
                newWidth = minWidth;
            }
            
            if (newHeight < minHeight) {
                newHeight = minHeight;
            }
            
            // 更新面板尺寸
            OutlinePanelManager.outlinePanel.style.width = `${newWidth}px`;
            OutlinePanelManager.outlinePanel.style.height = `${newHeight}px`;
        };
        
        const handleMouseUp = () => {
            if (!isResizing || !OutlinePanelManager.outlinePanel) return;
            
            isResizing = false;
            
            // 保存新的尺寸
            OutlinePanelManager.plugin.settings.outlinePanelPosition = {
                ...OutlinePanelManager.plugin.settings.outlinePanelPosition,
                width: parseInt(OutlinePanelManager.outlinePanel.style.width) || 320,
                height: parseInt(OutlinePanelManager.outlinePanel.style.height) || 400
            };
            OutlinePanelManager.plugin.saveSettings();
            

        };
        
        // 触控事件处理函数
        const handleTouchStart = (e: TouchEvent) => {
            if (!OutlinePanelManager.outlinePanel) return;
            
            isResizing = true;
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            startWidth = OutlinePanelManager.outlinePanel.offsetWidth;
            startHeight = OutlinePanelManager.outlinePanel.offsetHeight;
            
            // 阻止默认行为和事件冒泡
            e.preventDefault();
            e.stopPropagation();
        };
        
        const handleTouchMove = (e: TouchEvent) => {
            if (!isResizing || !OutlinePanelManager.outlinePanel) return;
            
            const deltaX = e.touches[0].clientX - startX;
            const deltaY = e.touches[0].clientY - startY;
            
            let newWidth = startWidth + deltaX;
            let newHeight = startHeight + deltaY;
            
            // 确保最小尺寸
            const minWidth = 280;
            const minHeight = 200;
            
            if (newWidth < minWidth) {
                newWidth = minWidth;
            }
            
            if (newHeight < minHeight) {
                newHeight = minHeight;
            }
            
            // 更新面板尺寸
            OutlinePanelManager.outlinePanel.style.width = `${newWidth}px`;
            OutlinePanelManager.outlinePanel.style.height = `${newHeight}px`;
            e.preventDefault();
        };
        
        const handleTouchEnd = () => {
            if (!isResizing || !OutlinePanelManager.outlinePanel) return;
            
            isResizing = false;
            
            // 保存新的尺寸
            OutlinePanelManager.plugin.settings.outlinePanelPosition = {
                ...OutlinePanelManager.plugin.settings.outlinePanelPosition,
                width: parseInt(OutlinePanelManager.outlinePanel.style.width) || 320,
                height: parseInt(OutlinePanelManager.outlinePanel.style.height) || 400
            };
            OutlinePanelManager.plugin.saveSettings();
            

        };
        
        // 添加鼠标事件监听器
        handle.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
        
        // 添加触控事件监听器
        handle.addEventListener('touchstart', handleTouchStart, { passive: false });
        // passive:false 保证 preventDefault 生效，避免移动端拖拽时页面同步滚动
        document.addEventListener('touchmove', handleTouchMove, { passive: false });
        document.addEventListener('touchend', handleTouchEnd);
    }

    // 添加面板拖拽功能
    static addPanelDrag() {
        if (!OutlinePanelManager.outlinePanel) return;
        
        const header = OutlinePanelManager.outlinePanel.querySelector('div') as HTMLElement;
        if (!header) return;
        
        let isDragging = false;
        let startX = 0;
        let startY = 0;
        let offsetX = 0;
        let offsetY = 0;
        
        // 鼠标事件处理函数
        const handleMouseDown = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            
            // 排除全局展开/折叠按钮和关闭按钮
            if (target.classList.contains('ex-outline-toggle-expand') || 
                target.classList.contains('ex-outline-panel-close')) {
                return;
            }
            
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            offsetX = OutlinePanelManager.outlinePanel!.offsetLeft;
            offsetY = OutlinePanelManager.outlinePanel!.offsetTop;
            e.preventDefault();
        };
        
        const handleMouseMove = (e: MouseEvent) => {
            if (!isDragging || !OutlinePanelManager.outlinePanel) return;
            
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            
            let newX = offsetX + dx;
            let newY = offsetY + dy;
            
            // 限制面板在窗口范围内
            const maxX = window.innerWidth - OutlinePanelManager.outlinePanel.offsetWidth;
            const maxY = window.innerHeight - OutlinePanelManager.outlinePanel.offsetHeight;
            
            newX = Math.max(0, Math.min(newX, maxX));
            newY = Math.max(0, Math.min(newY, maxY));
            
            OutlinePanelManager.outlinePanel.style.left = `${newX}px`;
            OutlinePanelManager.outlinePanel.style.top = `${newY}px`;
        };
        
        const handleMouseUp = () => {
            if (!isDragging || !OutlinePanelManager.outlinePanel) return;
            
            isDragging = false;
            
            // 保存位置
            OutlinePanelManager.plugin.settings.outlinePanelPosition = {
                ...OutlinePanelManager.plugin.settings.outlinePanelPosition,
                x: parseInt(OutlinePanelManager.outlinePanel.style.left) || 0,
                y: parseInt(OutlinePanelManager.outlinePanel.style.top) || 0
            };
            OutlinePanelManager.plugin.saveSettings();
            

        };
        
        // 触控事件处理函数
        const handleTouchStart = (e: TouchEvent) => {
            if (!OutlinePanelManager.outlinePanel) return;
            
            const touchTarget = e.touches[0].target as HTMLElement;
            
            // 排除全局展开/折叠按钮和关闭按钮
            if (touchTarget.classList.contains('ex-outline-toggle-expand') || 
                touchTarget.classList.contains('ex-outline-panel-close')) {
                return;
            }
            
            isDragging = true;
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            offsetX = OutlinePanelManager.outlinePanel.offsetLeft;
            offsetY = OutlinePanelManager.outlinePanel.offsetTop;
            e.preventDefault();
        };
        
        const handleTouchMove = (e: TouchEvent) => {
            if (!isDragging || !OutlinePanelManager.outlinePanel) return;
            
            const dx = e.touches[0].clientX - startX;
            const dy = e.touches[0].clientY - startY;
            
            let newX = offsetX + dx;
            let newY = offsetY + dy;
            
            // 限制面板在窗口范围内
            const maxX = window.innerWidth - OutlinePanelManager.outlinePanel.offsetWidth;
            const maxY = window.innerHeight - OutlinePanelManager.outlinePanel.offsetHeight;
            
            newX = Math.max(0, Math.min(newX, maxX));
            newY = Math.max(0, Math.min(newY, maxY));
            
            OutlinePanelManager.outlinePanel.style.left = `${newX}px`;
            OutlinePanelManager.outlinePanel.style.top = `${newY}px`;
            e.preventDefault();
        };
        
        const handleTouchEnd = () => {
            if (!isDragging || !OutlinePanelManager.outlinePanel) return;
            
            isDragging = false;
            
            // 保存位置
            OutlinePanelManager.plugin.settings.outlinePanelPosition = {
                ...OutlinePanelManager.plugin.settings.outlinePanelPosition,
                x: parseInt(OutlinePanelManager.outlinePanel.style.left) || 0,
                y: parseInt(OutlinePanelManager.outlinePanel.style.top) || 0
            };
            OutlinePanelManager.plugin.saveSettings();
            

        };
        
        // 添加鼠标事件监听器
        header.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
        
        // 添加触控事件监听器
        header.addEventListener('touchstart', handleTouchStart, { passive: false });
        // passive:false 保证 preventDefault 生效，避免移动端拖拽时页面同步滚动
        document.addEventListener('touchmove', handleTouchMove, { passive: false });
        document.addEventListener('touchend', handleTouchEnd);
    }

    // 移除大纲面板
    static removeOutlinePanel() {

        // 面板关闭时收起可能仍在显示的工具提示
        TooltipManager.hide();
        
        // 取消尚未执行的滚动恢复任务
        if (OutlinePanelManager.scrollRestoreFrame !== null) {
            window.cancelAnimationFrame(OutlinePanelManager.scrollRestoreFrame);
            OutlinePanelManager.scrollRestoreFrame = null;
        }
        OutlinePanelManager.isApplyingScrollPosition = false;
        if (OutlinePanelManager.scrollSaveTimer !== null) {
            window.clearTimeout(OutlinePanelManager.scrollSaveTimer);
            OutlinePanelManager.scrollSaveTimer = null;
        }
        
        // 面板关闭时保存当前滚动位置
        if (OutlinePanelManager.outlinePanel) {
            const container = OutlinePanelManager.outlinePanel.querySelector('#outline-content-container') as HTMLElement | null;
            if (container) {
                OutlinePanelManager.plugin.settings.outlineScrollTop = container.scrollTop;
                OutlinePanelManager.plugin.saveSettings();
            }
        }
        
        if (OutlinePanelManager.outlinePanel) {
            OutlinePanelManager.outlinePanel.remove();
            OutlinePanelManager.outlinePanel = null;
        }
        
        // 移除DOM中的面板元素（防止残留）
        const domPanel = document.getElementById('ex-outline-panel');
        if (domPanel) {
            domPanel.remove();
        }
    }
    
    static updateOutlinePanelCurrentFile() {
        if (!OutlinePanelManager.outlinePanel) return;
        
        const currentFileElement = OutlinePanelManager.outlinePanel.querySelector('.ex-outline-current-file');
        if (currentFileElement) {
            const activeFile = OutlinePanelManager.app.workspace.getActiveFile();
            if (activeFile && activeFile.extension === 'md') {
                const displayFileName = activeFile.name.includes('.excalidraw')
                    ? activeFile.name.replace('.excalidraw.md', '')
                    : activeFile.basename;
                currentFileElement.textContent = `当前文件：${displayFileName}`;
            } else {
                currentFileElement.textContent = `当前文件：未选择Markdown/Excalidraw文件`;
            }
        }
    }
    
    static updateOutlinePanel() {

        
        // 检查面板是否存在
        if (!OutlinePanelManager.outlinePanel) {
            return;
        }
        
        // 更新大纲内容
        OutlinePanelManager.updateOutlineContent();
    }
    
    static updateOutlineContent() {

        
        // 检查面板是否存在
        if (!OutlinePanelManager.outlinePanel) {
            return;
        }
        
        // 获取大纲列表元素
        const outlineList = OutlinePanelManager.outlinePanel.querySelector('#ex-outline-list');
        if (!outlineList) {
            new Notice('未找到大纲列表元素');
            return;
        }
        
        // 记录刷新前的滚动位置，重建列表后恢复到真正的滚动容器
        const scrollContainer = OutlinePanelManager.getScrollContainer();
        const previousScrollTop = scrollContainer ? scrollContainer.scrollTop : 0;
        
        // 获取当前大纲数据
        const outlineData = DataManager.getCurrentOutlineData();
        const elements = outlineData.elements;

        // 同步标题栏全局展开/折叠按钮的状态
        OutlinePanelManager.updateGlobalExpandButtonState(elements);

        
        
        if (elements.length === 0) {
            // 显示空状态
            if (MarkdownOutlineManager.isActiveMarkdownFile()) {
                outlineList.innerHTML = `
                    <div class="ex-outline-empty">
                        暂无标题
                        <div class="ex-outline-hint">在文档中添加 # 标题后会自动显示</div>
                    </div>
                `;
            } else {
                outlineList.innerHTML = `
                    <div class="ex-outline-empty">
                        暂无大纲条目
                        <div class="ex-outline-hint">点击"添加"按钮创建第一个大纲条目</div>
                    </div>
                `;
            }
            OutlinePanelManager.restoreScrollPosition(previousScrollTop);
            return;
        }
        
        // 清空现有内容
        TooltipManager.hideIfTargetInside(outlineList as HTMLElement);
        outlineList.innerHTML = '';
        
        // 获取可见元素
        const visibleElements = TreeManager.getVisibleElements(elements);
        
        // 添加大纲条目
        visibleElements.forEach((element: any) => {
            const outlineItem = OutlinePanelManager.createOutlineItemElement(element, elements);
            outlineList.appendChild(outlineItem);
        });
        
        // 添加末尾占位符，宽度与高度与一个大纲条目相同
        const placeholder = document.createElement('div');
        placeholder.className = 'ex-outline-item ex-outline-placeholder';
        placeholder.style.pointerEvents = 'none'; // 禁用交互
        placeholder.style.opacity = '0'; // 完全透明
        outlineList.appendChild(placeholder);
        
        // 确保只添加一次事件监听器
        const outlineListElement = outlineList as HTMLElement;
        if (!outlineListElement.dataset.dragEventsAdded) {

            // 设置拖拽放置区域
            outlineList.addEventListener('dragover', (e) => {
                e.preventDefault();
                const dragEvent = e as DragEvent;
                const draggedItem = outlineList.querySelector('.ex-outline-item.dragging') as HTMLElement | null;
                if (!draggedItem) return;
                
                // 跟随指针移动拖拽中的条目
                OutlinePanelManager.moveDragItem(outlineListElement, draggedItem, dragEvent.clientY);
            });
            
            outlineList.addEventListener('drop', async (e) => {
                e.preventDefault();
                const dragEvent = e as DragEvent;
                const draggedId = dragEvent.dataTransfer?.getData('text/plain');
                if (!draggedId) return;
                
                try {
                    // 按当前 DOM 顺序提交排序
                    await OutlinePanelManager.commitDragReorder(outlineListElement, draggedId);
                } catch (error) {
                    new Notice('拖拽排序失败: ' + (error as Error).message);
                }
            });
            
            // 标记事件监听器已添加
            outlineListElement.dataset.dragEventsAdded = 'true';
        }
        
        // 恢复刷新前的滚动位置
        OutlinePanelManager.restoreScrollPosition(previousScrollTop);
    }
    
    /**
     * 获取拖拽落点后的参考元素
     * 鼠标拖拽（dragover）与触摸长按拖拽共用此逻辑
     */
    static getDragAfterElement(container: HTMLElement, y: number): HTMLElement | null {
        const elements = container.querySelectorAll(".ex-outline-item:not(.dragging):not(.ex-outline-placeholder)");
        const draggableElements = Array.from(elements) as HTMLElement[];
        
        const closest: { offset: number; element: HTMLElement | null } = {
            offset: Number.NEGATIVE_INFINITY,
            element: null
        };
        
        draggableElements.forEach((child) => {
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;
            
            if (offset < 0 && offset > closest.offset) {
                closest.offset = offset;
                closest.element = child;
            }
        });
        
        return closest.element;
    }
    
    /**
     * 将拖拽中的条目移动到指针所在位置
     * 鼠标拖拽（dragover）与触摸长按拖拽共用此逻辑
     * 位置没有变化时不再重排 DOM：重复 insertBefore 会导致节点反复移除/插入，
     * 入场动画被反复重放，条目会出现剧烈抖动
     */
    static moveDragItem(container: HTMLElement, draggedItem: HTMLElement, y: number) {
        const afterElement = OutlinePanelManager.getDragAfterElement(container, y);
        // 没有参考元素时插入到末尾占位符之前
        const placeholder = container.querySelector('.ex-outline-placeholder');
        const target = afterElement || placeholder;
        
        if (target) {
            // 已处于目标位置，跳过重排
            if (draggedItem.nextElementSibling === target) return;
            container.insertBefore(draggedItem, target);
            return;
        }
        
        if (container.lastElementChild !== draggedItem) {
            container.appendChild(draggedItem);
        }
    }
    
    /**
     * 按当前 DOM 顺序提交拖拽排序
     * 鼠标拖拽（drop）与触摸长按拖拽共用此逻辑
     */
    static async commitDragReorder(outlineList: HTMLElement, draggedId: string) {
        if (!draggedId) return;
        
        // 获取当前面板中的所有项目（按新的DOM顺序）
        const items = outlineList.querySelectorAll(".ex-outline-item:not(.ex-outline-placeholder)");
        const visibleOrder = Array.from(items)
            .map(item => (item as HTMLElement).dataset.elementId)
            .filter((id): id is string => id !== undefined);
        
        // 获取当前数据以判断是否为部分重排序
        const currentData = DataManager.getCurrentOutlineData();
        const isPartialReorder = visibleOrder.length < currentData.elements.length;
        
        // 执行重排序
        await OutlineItemManager.reorderOutlineElements(visibleOrder, isPartialReorder, draggedId);
    }
    
    /**
     * 同步标题栏“展开/折叠所有大纲条目”按钮的状态。
     * 只要有一个带子条目的条目处于展开状态，按钮即显示为展开状态（▼），反之显示为折叠状态（▶）。
     */
    static updateGlobalExpandButtonState(elements: any[] = DataManager.getCurrentOutlineData().elements) {
        if (!OutlinePanelManager.outlinePanel) return;

        const toggleButton = OutlinePanelManager.outlinePanel.querySelector('.ex-outline-toggle-expand') as HTMLElement | null;
        if (!toggleButton) return;

        const anyExpanded = elements.some((el: any) =>
            Array.isArray(el.childrenIds) && el.childrenIds.length > 0 && !!el.isExpanded
        );

        toggleButton.dataset.expanded = anyExpanded ? 'true' : 'false';
        toggleButton.innerHTML = anyExpanded ? '▼' : '▶';

        // 若提示正显示在此按钮上，同步刷新文本，避免点击后仍显示旧状态
        TooltipManager.refresh(
            toggleButton,
            anyExpanded ? '折叠所有大纲条目' : '展开所有大纲条目'
        );

        // 记录当前全局状态，供下次打开面板时还原
        OutlinePanelManager.plugin.settings.isAllExpanded = anyExpanded;
    }
    
    // 过滤大纲条目
    static filterOutlineItems(searchTerm: string) {
        const outlineList = OutlinePanelManager.outlinePanel?.querySelector('#ex-outline-list');
        if (!outlineList) return;
        
        const items = outlineList.querySelectorAll('.ex-outline-item');
        items.forEach((item: HTMLElement) => {
            const text = item.querySelector('.ex-outline-item-text')?.textContent || '';
            if (text.toLowerCase().includes(searchTerm.toLowerCase())) {
                item.style.display = 'flex';
            } else {
                item.style.display = 'none';
            }
        });
    }
    
    // 创建大纲条目元素
    static createOutlineItemElement(element: any, allElements: Array<any>) {
        // 创建条目容器
        const item = document.createElement('div');
        item.className = 'ex-outline-item';
        item.setAttribute('data-level', element.level.toString());
        item.setAttribute('data-id', element.id);
        item.setAttribute('data-element-id', element.id); // 添加element-id属性，用于拖拽排序
        
        // 创建竖线容器，用于统一管理竖线
        const verticalLinesContainer = document.createElement('div');
        verticalLinesContainer.className = 'ex-outline-vertical-lines-container';
        
        // 为每个级别添加竖线（从1级到当前级别）
        for (let l = 1; l <= element.level; l++) {
            const verticalLine = document.createElement('div');
            verticalLine.className = `ex-outline-vertical-line ex-outline-vertical-line-level-${l}`;
            verticalLinesContainer.appendChild(verticalLine);
        }
        
        // 添加竖线容器到条目
        item.appendChild(verticalLinesContainer);
        
        // 添加展开/折叠按钮（如果有子元素）
        if (element.childrenIds && element.childrenIds.length > 0) {
            const expandBtn = document.createElement('div');
            expandBtn.className = `ex-outline-expand-btn ${element.isExpanded ? 'expanded' : ''}`;
            TooltipManager.attach(expandBtn, () => element.isExpanded ? '折叠' : '展开');
            expandBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                OutlineItemManager.toggleOutlineItemExpand(element.id);
            });
            
            // 添加鼠标事件支持，确保蓝牙鼠标在移动设备上也能显示悬停效果
            expandBtn.addEventListener('mouseenter', () => {
                expandBtn.classList.add('touch-hover');
            });
            
            expandBtn.addEventListener('mouseleave', () => {
                expandBtn.classList.remove('touch-hover');
            });
            
            item.appendChild(expandBtn);
        } else {
            // 添加占位符，保持对齐
            const placeholder = document.createElement('div');
            placeholder.className = 'ex-outline-expand-placeholder';
            item.appendChild(placeholder);
        }
        
        // 添加条目文本
        const textElement = document.createElement('div');
        textElement.className = 'ex-outline-item-text';
        textElement.textContent = element.text;
        item.appendChild(textElement);
        
        // 添加条目移动按钮容器
        const moveButtonsContainer = document.createElement('div');
        moveButtonsContainer.className = 'ex-outline-move-buttons';
        
        // 添加上移按钮
        const moveUpButton = document.createElement('div');
        moveUpButton.className = 'ex-outline-move-btn';
        moveUpButton.innerHTML = '▲';
        TooltipManager.attach(moveUpButton, '上移条目');
        moveUpButton.addEventListener('click', (e) => {
            e.stopPropagation();
            OutlineItemManager.moveOutlineItem(element.id, -1);
        });
        // 移动端蓝牙鼠标的悬停反馈
        moveUpButton.addEventListener('mouseenter', () => {
            moveUpButton.classList.add('touch-hover');
        });
        moveUpButton.addEventListener('mouseleave', () => {
            moveUpButton.classList.remove('touch-hover');
        });
        moveButtonsContainer.appendChild(moveUpButton);
        
        // 添加下移按钮
        const moveDownButton = document.createElement('div');
        moveDownButton.className = 'ex-outline-move-btn';
        moveDownButton.innerHTML = '▼';
        TooltipManager.attach(moveDownButton, '下移条目');
        moveDownButton.addEventListener('click', (e) => {
            e.stopPropagation();
            OutlineItemManager.moveOutlineItem(element.id, 1);
        });
        moveDownButton.addEventListener('mouseenter', () => {
            moveDownButton.classList.add('touch-hover');
        });
        moveDownButton.addEventListener('mouseleave', () => {
            moveDownButton.classList.remove('touch-hover');
        });
        moveButtonsContainer.appendChild(moveDownButton);
        
        item.appendChild(moveButtonsContainer);
        
        // 添加层级下拉选择框
        const levelSelect = document.createElement('select');
        levelSelect.className = 'ex-outline-level-select';
        
        // 添加层级选项，文本改为L+数字格式
        // Markdown 标题支持 1-6 级，Excalidraw 大纲支持 1-5 级
        const maxLevel = element.isMarkdown ? 6 : 5;
        for (let i = 1; i <= maxLevel; i++) {
            const option = document.createElement('option');
            option.value = i.toString();
            option.textContent = `L${i}`;
            if (i === element.level) {
                option.selected = true;
            }
            levelSelect.appendChild(option);
        }
        
        // 添加层级变化事件
        levelSelect.addEventListener('change', (e) => {
            const newLevel = parseInt((e.target as HTMLSelectElement).value);

            OutlineItemManager.changeOutlineItemLevel(element.id, newLevel);
        });
        
        item.appendChild(levelSelect);
        
        // 添加关闭按钮，用于删除条目
        // Markdown 文档的大纲来自标题，删除标题会丢失正文内容，因此不提供删除按钮
        if (!element.isMarkdown) {
            const deleteButton = document.createElement('div');
            deleteButton.className = 'ex-outline-delete-btn';
            deleteButton.innerHTML = '&times;';
            TooltipManager.attach(deleteButton, '删除大纲条目');

            // 添加删除按钮事件
            deleteButton.addEventListener('click', (e) => {
                e.stopPropagation(); // 防止触发条目点击事件

                // 直接删除条目，不显示确认对话框
                OutlineItemManager.deleteOutlineItem(element.id);
            });

            // 添加鼠标事件支持，确保蓝牙鼠标在移动设备上也能显示悬停效果
            deleteButton.addEventListener('mouseenter', () => {
                deleteButton.classList.add('touch-hover');
            });

            deleteButton.addEventListener('mouseleave', () => {
                deleteButton.classList.remove('touch-hover');
            });

            item.appendChild(deleteButton);
        }
        
        // 添加点击事件
        item.addEventListener('click', (e) => {
            // 检查点击目标是否为层级下拉选择框或其内部元素
            if (e.target === levelSelect || levelSelect.contains(e.target as Node)) {
                // 如果是层级下拉选择框，则不执行聚焦操作
                return;
            }

            // 单击聚焦（延迟执行，双击触发右键菜单时会被取消，避免两种操作同时触发）
            OutlineItemManager.handleOutlineItemClick(() => {
                if (element.isMarkdown) {
                    // 聚焦到 Markdown 文档中的标题
                    MarkdownOutlineManager.focusHeading(element);
                    return;
                }

                // 定位到对应的Excalidraw元素
                OutlinePanelManager.plugin.focusExcalidrawElement(element.id);
            });
        });
        
        // 添加右键菜单 - 只在鼠标右键时触发，触摸设备不通过长按触发
        item.addEventListener('contextmenu', (e) => {
            // 检查是否为触摸事件触发的右键菜单
            const isTouchContextMenu = e instanceof PointerEvent && e.pointerType === 'touch';
            if (isTouchContextMenu) {
                return; // 触摸设备上不触发右键菜单
            }
            
            e.preventDefault();
            OutlineItemManager.showOutlineItemContextMenu(e, element);
        });
        
        // 添加长按拖拽支持
        OutlineItemManager.addLongPressDragSupport(item, element);
        
        // 添加双击（触屏为连续两次点按）打开右键菜单，兼容移动端连接蓝牙鼠标的情况
        OutlineItemManager.addDoubleTapContextMenuSupport(item, element);
        
        return item;
    }
}
