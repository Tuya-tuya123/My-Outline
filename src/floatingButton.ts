import { App } from 'obsidian';
import { OutlinePanelManager } from './outlinePanel';
import { OutlineItemManager } from './outlineItemManager';
import { TooltipManager } from './tooltipManager';
import type ExcalidrawOutlinePlugin from '../main';

export class FloatingButtonManager {
    private static app: App;
    private static plugin: ExcalidrawOutlinePlugin;
    private static floatingButton: HTMLElement | null = null;
    // 悬浮按钮是否正处于拖拽中（拖拽期间不显示工具提示）
    private static isDraggingFloatingButton = false;
    
    static init(app: App, plugin: ExcalidrawOutlinePlugin) {
        FloatingButtonManager.app = app;
        FloatingButtonManager.plugin = plugin;
    }
    
    static cleanup() {
        FloatingButtonManager.removeFloatingButton();
    }
    
    static getFloatingButton(): HTMLElement | null {
        return FloatingButtonManager.floatingButton;
    }
    
    static initFloatingButton() {
        // 检查是否已存在
        if (FloatingButtonManager.floatingButton) {
            return;
        }
        
        // 创建悬浮按钮容器
        FloatingButtonManager.floatingButton = document.createElement('div');
        FloatingButtonManager.floatingButton.id = 'excalidraw-outline-floating-button';
        
        // 设置初始位置
        const pos = FloatingButtonManager.plugin.settings.floatingButtonPosition;
        FloatingButtonManager.floatingButton.style.left = `${pos.x}px`;
        FloatingButtonManager.floatingButton.style.top = `${pos.y}px`;
        
        // 上半部分按钮：打开/关闭大纲面板
        const topButton = document.createElement('div');
        topButton.id = 'excalidraw-outline-top-button';
        topButton.innerHTML = '📋';
        
        // 下半部分按钮：添加大纲条目
        const bottomButton = document.createElement('div');
        bottomButton.id = 'excalidraw-outline-bottom-button';
        bottomButton.innerHTML = '➕';
        
        // 添加右侧拖拽按钮
        const dragButton = document.createElement('div');
        dragButton.id = 'excalidraw-outline-drag-button';

        // 添加工具提示（自定义实现，兼容桌面悬停与移动端触屏/蓝牙鼠标）
        TooltipManager.attach(topButton, '打开/关闭大纲面板');
        TooltipManager.attach(bottomButton, '添加大纲条目');
        TooltipManager.attach(dragButton, '长按可拖拽', {
            suppressOnHover: () => FloatingButtonManager.isDraggingFloatingButton
        });
        
        // 添加按钮到容器
        FloatingButtonManager.floatingButton.appendChild(topButton);
        FloatingButtonManager.floatingButton.appendChild(bottomButton);
        FloatingButtonManager.floatingButton.appendChild(dragButton);
        
        // 添加到文档
        document.body.appendChild(FloatingButtonManager.floatingButton);
        
        // 添加按钮事件
        topButton.addEventListener('click', () => OutlinePanelManager.toggleOutlinePanel());
        bottomButton.addEventListener('click', () => OutlineItemManager.showAddOutlineMenu());
        
        // 添加拖拽功能
        FloatingButtonManager.addFloatingButtonDrag();
        
        // 更新可见性
        FloatingButtonManager.updateFloatingButtonVisibility();
    }
    
    static addFloatingButtonDrag() {
        if (!FloatingButtonManager.floatingButton) return;
        
        let isDragging = false;
        let startX = 0;
        let startY = 0;
        let offsetX = 0;
        let offsetY = 0;
        let maxX = 0;
        let maxY = 0;
        let currentX = 0;
        let currentY = 0;
        let pendingFrame: number | null = null;
        // 触摸拖拽时，只有产生明显位移才隐藏工具提示，避免手指轻微抖动导致提示瞬间消失
        let tooltipHiddenByDrag = false;
        
        // 初始化位置 - 使用transform替代left/top，提高性能
        const pos = FloatingButtonManager.plugin.settings.floatingButtonPosition;
        currentX = pos.x;
        currentY = pos.y;
        FloatingButtonManager.applyTransform(currentX, currentY);
        FloatingButtonManager.floatingButton.style.left = '0';
        FloatingButtonManager.floatingButton.style.top = '0';
        
        const dragButton = document.getElementById('excalidraw-outline-drag-button');
        if (!dragButton) return;

        // 只应用最新位置，避免每个移动事件都排队一帧造成滞后
        const applyLatestPosition = () => {
            pendingFrame = null;
            FloatingButtonManager.applyTransform(currentX, currentY);
        };

        const scheduleApply = () => {
            if (pendingFrame !== null) return;
            pendingFrame = requestAnimationFrame(applyLatestPosition);
        };

        const updatePosition = (clientX: number, clientY: number) => {
            const dx = clientX - startX;
            const dy = clientY - startY;

            // 限制在视窗范围内
            currentX = Math.max(0, Math.min(offsetX + dx, maxX));
            currentY = Math.max(0, Math.min(offsetY + dy, maxY));

            scheduleApply();
        };

        // 鼠标移动事件处理
        const handleMouseMove = (e: MouseEvent) => {
            if (!isDragging) return;
            // 拖拽过程中不显示工具提示
            TooltipManager.hide();
            updatePosition(e.clientX, e.clientY);
            e.preventDefault();
        };
        
        // 触控移动事件处理
        const handleTouchMove = (e: TouchEvent) => {
            if (!isDragging || e.touches.length === 0) return;
            const clientX = e.touches[0].clientX;
            const clientY = e.touches[0].clientY;

            // 明显移动后才视为拖拽，此时才隐藏工具提示
            if (!tooltipHiddenByDrag) {
                const dx = clientX - startX;
                const dy = clientY - startY;
                if (Math.sqrt(dx * dx + dy * dy) > 6) {
                    tooltipHiddenByDrag = true;
                    TooltipManager.hide();
                }
            }

            updatePosition(clientX, clientY);
            e.preventDefault();
        };

        const beginDrag = (clientX: number, clientY: number, hideTooltipNow: boolean) => {
            isDragging = true;
            FloatingButtonManager.isDraggingFloatingButton = true;
            tooltipHiddenByDrag = false;
            startX = clientX;
            startY = clientY;
            offsetX = currentX;
            offsetY = currentY;

            // 缓存视窗可用范围
            const buttonWidth = FloatingButtonManager.floatingButton!.offsetWidth;
            const buttonHeight = FloatingButtonManager.floatingButton!.offsetHeight;
            maxX = Math.max(0, window.innerWidth - buttonWidth);
            maxY = Math.max(0, window.innerHeight - buttonHeight);

            FloatingButtonManager.floatingButton!.addClass('ex-outline-dragging');

            // 鼠标拖拽立即隐藏提示；触摸按下先保留提示，移动后再隐藏
            if (hideTooltipNow) {
                TooltipManager.hide();
            }
        };

        // 鼠标按下事件 - 仅在拖拽按钮上触发
        dragButton.addEventListener('mousedown', (e) => {
            // 触摸后浏览器可能补发 mousedown，忽略以避免瞬间隐藏刚弹出的提示
            if (TooltipManager.wasRecentlyTouched()) {
                return;
            }
            beginDrag(e.clientX, e.clientY, true);
            document.addEventListener('mousemove', handleMouseMove);
            e.preventDefault();
        });
        
        // 触控事件 - 仅在拖拽按钮上触发
        // passive:false 确保可以阻止页面滚动，否则移动端移动事件会被滚动挤压而变卡
        dragButton.addEventListener('touchstart', (e) => {
            if (e.touches.length === 0) return;
            beginDrag(e.touches[0].clientX, e.touches[0].clientY, false);
            document.addEventListener('touchmove', handleTouchMove, { passive: false });
            e.preventDefault();
        }, { passive: false });
        
        // 释放事件处理函数
        const handleRelease = () => {
            if (!isDragging || !FloatingButtonManager.floatingButton) return;

            isDragging = false;
            FloatingButtonManager.isDraggingFloatingButton = false;
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('touchmove', handleTouchMove);

            // 确保最终位置立即生效
            if (pendingFrame !== null) {
                cancelAnimationFrame(pendingFrame);
                pendingFrame = null;
            }
            FloatingButtonManager.applyTransform(currentX, currentY);
            FloatingButtonManager.floatingButton.removeClass('ex-outline-dragging');

            // 保存位置
            FloatingButtonManager.plugin.settings.floatingButtonPosition = {
                x: Math.round(currentX),
                y: Math.round(currentY)
            };
            FloatingButtonManager.plugin.saveSettings();
        };
        
        // 鼠标释放事件
        document.addEventListener('mouseup', handleRelease);
        
        // 触控释放事件
        document.addEventListener('touchend', handleRelease);
        document.addEventListener('touchcancel', handleRelease);
    }

    private static applyTransform(x: number, y: number) {
        if (!FloatingButtonManager.floatingButton) return;
        FloatingButtonManager.floatingButton.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    
    static removeFloatingButton() {
        TooltipManager.hide();
        if (FloatingButtonManager.floatingButton) {
            FloatingButtonManager.floatingButton.remove();
            FloatingButtonManager.floatingButton = null;
        }
    }
    
    static toggleFloatingButtonVisibility() {
        // 切换可见性状态
        FloatingButtonManager.plugin.settings.isFloatingButtonVisible = !FloatingButtonManager.plugin.settings.isFloatingButtonVisible;
        
        // 保存设置
        FloatingButtonManager.plugin.saveSettings();
        
        // 更新按钮实际可见性
        FloatingButtonManager.updateFloatingButtonVisibility();
    }
    
    static updateFloatingButtonVisibility() {
        // Excalidraw 视图与普通 Markdown 文档都支持大纲面板
        const activeFile = FloatingButtonManager.app.workspace.getActiveFile();
        const isSupportedFile = activeFile !== null && activeFile.extension === 'md';
        
        if (isSupportedFile && FloatingButtonManager.plugin.settings.isFloatingButtonVisible) {
            // 显示悬浮按钮
            if (!FloatingButtonManager.floatingButton) {
                FloatingButtonManager.initFloatingButton();
            } else {
                FloatingButtonManager.floatingButton.style.display = 'flex';
            }
        } else {
            // 隐藏悬浮按钮
            TooltipManager.hide();
            if (FloatingButtonManager.floatingButton) {
                FloatingButtonManager.floatingButton.style.display = 'none';
            }
        }
    }
}