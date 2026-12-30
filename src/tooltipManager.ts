// 通用工具提示
// 桌面端使用 mouseenter/mouseleave；移动端（含蓝牙鼠标触屏设备）缺少原生 title 提示，
// 参考插件中已有的 touchstart / touch-hover 适配方式，在触摸时手动显示提示。

interface TooltipOptions {
    /** 返回 true 时不响应悬停提示（例如拖拽手柄在拖拽过程中） */
    suppressOnHover?: () => boolean;
}

type TooltipText = string | (() => string);

export class TooltipManager {
    private static tooltipElement: HTMLElement | null = null;
    private static hideTimer: number | null = null;
    private static lastTouchAt = 0;
    // 当前显示提示的目标元素，用于在状态变化后刷新文本
    private static currentTarget: HTMLElement | null = null;

    /**
     * 为元素绑定工具提示
     */
    static attach(element: HTMLElement, text: TooltipText, options: TooltipOptions = {}) {
        const resolveText = () => typeof text === 'function' ? text() : text;

        element.addEventListener('mouseenter', () => {
            if (options.suppressOnHover && options.suppressOnHover()) {
                return;
            }
            // 移动端点击后可能补发 mouseenter，忽略这次合成事件避免提示常驻
            if (TooltipManager.wasRecentlyTouched()) {
                return;
            }
            TooltipManager.show(element, resolveText());
        });

        element.addEventListener('mouseleave', () => {
            if (TooltipManager.wasRecentlyTouched()) {
                return;
            }
            TooltipManager.hide();
        });

        element.addEventListener('touchstart', () => {
            TooltipManager.lastTouchAt = Date.now();
            TooltipManager.show(element, resolveText());
        }, { passive: true });

        // 部分移动端 WebView 下 touchstart 可能被上层手势逻辑拦截，追加 pointerdown 兜底
        element.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'touch') {
                TooltipManager.lastTouchAt = Date.now();
            }
            TooltipManager.show(element, resolveText());
        });

        element.addEventListener('touchend', () => {
            // 触摸结束后稍作停留，便于移动端看清提示
            TooltipManager.hide(1500);
        });

        element.addEventListener('touchcancel', () => {
            // 触摸被取消（如页面滚动接管）时同样保留一小段时间
            TooltipManager.hide(800);
        });
    }

    /**
     * 近期是否发生过触摸，用于忽略浏览器补发的合成鼠标事件
     */
    static wasRecentlyTouched(ms: number = 1000): boolean {
        return Date.now() - TooltipManager.lastTouchAt < ms;
    }

    static show(target: HTMLElement, text: string) {
        if (TooltipManager.hideTimer !== null) {
            window.clearTimeout(TooltipManager.hideTimer);
            TooltipManager.hideTimer = null;
        }

        const tooltip = TooltipManager.ensureTooltipElement();
        tooltip.textContent = text;
        tooltip.addClass('ex-outline-tooltip-visible');
        TooltipManager.currentTarget = target;

        // 先显示再测量，避免尺寸为 0
        TooltipManager.positionTooltip(target);
    }

    /**
     * 在提示已显示时刷新文本（例如按钮状态在点击后发生变化）。
     * 仅当目标元素正是当前提示的目标时才生效。
     */
    static refresh(target: HTMLElement, text: string) {
        if (!TooltipManager.tooltipElement) return;
        if (TooltipManager.currentTarget !== target) return;
        if (!TooltipManager.tooltipElement.hasClass('ex-outline-tooltip-visible')) return;

        TooltipManager.tooltipElement.textContent = text;
        TooltipManager.positionTooltip(target);
    }

    /**
     * 当提示的目标元素位于指定容器内时收起提示。
     * 用于重建列表前清理，避免提示停留在已被移除的条目按钮上。
     */
    static hideIfTargetInside(container: HTMLElement) {
        if (TooltipManager.currentTarget && container.contains(TooltipManager.currentTarget)) {
            TooltipManager.hide();
        }
    }

    private static positionTooltip(target: HTMLElement) {
        if (!TooltipManager.tooltipElement) return;

        const tooltip = TooltipManager.tooltipElement;
        const targetRect = target.getBoundingClientRect();
        const tooltipRect = tooltip.getBoundingClientRect();
        const margin = 8;

        let left = targetRect.left + targetRect.width / 2 - tooltipRect.width / 2;
        let top = targetRect.top - tooltipRect.height - margin;

        // 上方空间不足时显示在下方
        if (top < margin) {
            top = targetRect.bottom + margin;
        }

        // 限制在视窗范围内
        left = Math.max(margin, Math.min(left, window.innerWidth - tooltipRect.width - margin));
        if (top + tooltipRect.height > window.innerHeight - margin) {
            top = Math.max(margin, window.innerHeight - tooltipRect.height - margin);
        }

        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`;
    }

    static hide(delay: number = 0) {
        if (TooltipManager.hideTimer !== null) {
            window.clearTimeout(TooltipManager.hideTimer);
            TooltipManager.hideTimer = null;
        }

        const hideNow = () => {
            TooltipManager.hideTimer = null;
            TooltipManager.currentTarget = null;
            if (TooltipManager.tooltipElement) {
                TooltipManager.tooltipElement.removeClass('ex-outline-tooltip-visible');
            }
        };

        if (delay > 0) {
            TooltipManager.hideTimer = window.setTimeout(hideNow, delay);
        } else {
            hideNow();
        }
    }

    private static ensureTooltipElement(): HTMLElement {
        if (!TooltipManager.tooltipElement) {
            const tooltip = document.createElement('div');
            tooltip.className = 'ex-outline-tooltip';
            document.body.appendChild(tooltip);
            TooltipManager.tooltipElement = tooltip;
        }
        return TooltipManager.tooltipElement;
    }

    static cleanup() {
        if (TooltipManager.hideTimer !== null) {
            window.clearTimeout(TooltipManager.hideTimer);
            TooltipManager.hideTimer = null;
        }
        if (TooltipManager.tooltipElement) {
            TooltipManager.tooltipElement.remove();
            TooltipManager.tooltipElement = null;
        }
    }
}
