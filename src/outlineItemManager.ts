import { App, Notice } from 'obsidian';
import { TreeManager } from './treeManager';
import { DialogUtils } from './dialogUtils';
import { ExcalidrawInteraction } from './excalidrawInteraction';
import { DataManager } from './dataManager';
import { OutlinePanelManager } from './outlinePanel';
import { MarkdownOutlineManager } from './markdownOutlineManager';
import ExcalidrawOutlinePlugin from '../main';

export class OutlineItemManager {
    private static app: App;
    private static plugin: ExcalidrawOutlinePlugin;
    // 最近一次弹出右键菜单的时间，避免鼠标双击与触摸双击同时命中导致菜单重复弹出
    private static lastContextMenuTime = 0;
    // 延迟执行的单击聚焦计时器，双击弹出右键菜单时需要取消
    private static pendingItemClickTimer: number | null = null;
    // 单击延迟时间，与双击判定窗口一致
    private static readonly SINGLE_CLICK_DELAY = 300;

    static init(app: App, plugin: ExcalidrawOutlinePlugin) {
        OutlineItemManager.app = app;
        OutlineItemManager.plugin = plugin;
    }

    // 单击大纲条目：延迟执行，若期间识别到双击则取消，实现单击与双击分离
    static handleOutlineItemClick(action: () => void) {
        // 右键菜单刚弹出（双击）时不再执行单击聚焦
        if (Date.now() - OutlineItemManager.lastContextMenuTime < 400) {
            return;
        }

        // 连续第二次点击说明是双击，取消挂起的单击聚焦
        if (OutlineItemManager.pendingItemClickTimer !== null) {
            OutlineItemManager.cancelPendingItemClick();
            return;
        }

        OutlineItemManager.pendingItemClickTimer = window.setTimeout(() => {
            OutlineItemManager.pendingItemClickTimer = null;
            action();
        }, OutlineItemManager.SINGLE_CLICK_DELAY);
    }

    // 取消挂起的单击聚焦
    static cancelPendingItemClick() {
        if (OutlineItemManager.pendingItemClickTimer !== null) {
            window.clearTimeout(OutlineItemManager.pendingItemClickTimer);
            OutlineItemManager.pendingItemClickTimer = null;
        }
    }

    // 显示添加大纲菜单
    static async showAddOutlineMenu() {
        // Markdown 文档的大纲由标题自动生成
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            new Notice('Markdown 文档的大纲由标题自动生成，请在文档中添加或修改标题');
            return;
        }

        // 当前标签页不是 Markdown 文档或 Excalidraw 画布
        if (!ExcalidrawInteraction.isActiveFileExcalidraw()) {
            new Notice('请先打开Markdown 文档或 Excalidraw 画布');
            return;
        }

        // 自动获取选中元素，根据数量执行相应操作
        const selectedElements = await ExcalidrawInteraction.getExcalidrawSelectedElementsAsync();

        if (selectedElements.length === 0) {
            new Notice('请先选中Excalidraw元素');
            return;
        }

        // 检测所选元素是否已经添加过大纲条目
        const outlineData = DataManager.getCurrentOutlineData();
        const existingElementIds = new Set(
            outlineData.elements.map(item => item.elementId).filter(id => id !== null && id !== undefined)
        );

        // 检查是否有元素已经存在大纲条目
        const hasExistingItem = selectedElements.some((element: any) => existingElementIds.has(element.id));

        if (hasExistingItem) {
            new Notice('已添加条目');
            return;
        }

        if (selectedElements.length === 1) {
            OutlineItemManager.addOutlineItem(selectedElements[0]);
        } else if (selectedElements.length > 1) {
            OutlineItemManager.batchAddOutlineItems(selectedElements);
        }
    }

    // 添加大纲条目
    static addOutlineItem(excalidrawElement?: any) {
        // 使用新的createMultiInputDialog函数，支持多个输入框和层级选择
        DialogUtils.createMultiInputDialog(
            '添加大纲条目',
            '请输入大纲条目标题并选择层级',
            [excalidrawElement ? (
                excalidrawElement.type === 'frame'
                    ? excalidrawElement.name || '新大纲条目'
                    : excalidrawElement.text || '新大纲条目'
            ) : '新大纲条目']
        ).then((values) => {
            if (values && values.length > 0 && values[0].text) {
                const { text, level } = values[0];

                // 创建新的大纲条目，关联Excalidraw元素
                const newItem = {
                    // 确保使用Excalidraw元素的实际ID，而不是生成新ID
                    id: excalidrawElement ? excalidrawElement.id : `outline-${Date.now()}`,
                    text: text,
                    level: level,
                    // 保存元素的位置信息
                    position: excalidrawElement ? {
                        x: excalidrawElement.x || excalidrawElement.position?.x || 0,
                        y: excalidrawElement.y || excalidrawElement.position?.y || 0
                    } : { x: 0, y: 0 },
                    // 保存元素的真实ID，确保聚焦时能正确找到元素
                    elementId: excalidrawElement ? excalidrawElement.id : null,
                    // 保存元素类型
                    type: excalidrawElement ? excalidrawElement.type : 'text',
                    parentId: null,
                    childrenIds: [],
                    isExpanded: true,
                    weExpanded: true
                };

                // 获取当前大纲数据
                const outlineData = DataManager.getCurrentOutlineData();

                // 添加新条目
                outlineData.elements.push(newItem);

                // 计算父子关系
                const { elements: updatedElements } = TreeManager.calculateParentChildRelations(outlineData.elements);
                outlineData.elements = updatedElements;

                // 保存数据
                DataManager.saveCurrentOutlineData(outlineData);

                // 更新大纲面板
                OutlinePanelManager.updateOutlineContent();

                new Notice(`已添加大纲条目: ${text}`);
            }
        });
    }

    // 批量添加大纲条目
    static batchAddOutlineItems(excalidrawElements?: any[]) {
        // 检查是否有选中元素，如果有则使用多输入框对话框
        if (excalidrawElements && excalidrawElements.length > 0) {
            // 准备默认值数组，每个元素对应一个输入框
            const defaultValues = excalidrawElements.map((el, index) =>
                el.type === 'frame'
                    ? el.name || `新条目 ${index + 1}`
                    : el.text || `新条目 ${index + 1}`
            );

            // 使用新的createMultiInputDialog函数，支持多个输入框和层级选择
            DialogUtils.createMultiInputDialog(
                '添加大纲条目',
                `请为${excalidrawElements.length}个选中元素输入大纲标题并选择层级`,
                defaultValues
            ).then((values) => {
                if (values && values.length > 0) {
                    // 过滤掉空文本值
                    const validItems = values.filter(item => item.text.trim());
                    if (validItems.length === 0) return;

                    // 为每个选中元素创建大纲条目
                    const elements = excalidrawElements.map((el, index) => {
                        const { text, level } = values[index];
                        return {
                            id: el.id,
                            text: text || `新条目 ${index + 1}`,
                            level: level || 1,
                            // 保存元素的位置信息
                            position: el.position || { x: el.x || 0, y: el.y || 0 },
                            // 保存元素的真实ID，确保聚焦时能正确找到元素
                            elementId: el.id,
                            type: el.type || 'text',
                            parentId: null,
                            childrenIds: [],
                            isExpanded: true,
                            weExpanded: true
                        };
                    });

                    // 获取当前大纲数据
                    const outlineData = DataManager.getCurrentOutlineData();

                    // 添加新条目
                    outlineData.elements.push(...elements);

                    // 计算父子关系
                    const { elements: updatedElements } = TreeManager.calculateParentChildRelations(outlineData.elements);
                    outlineData.elements = updatedElements;

                    // 保存数据
                    DataManager.saveCurrentOutlineData(outlineData);

                    // 更新大纲面板
                    OutlinePanelManager.updateOutlineContent();

                    new Notice(`已批量添加 ${elements.length} 个大纲条目`);
                }
            });
            return;
        }

        // 没有选中元素时，使用单行输入框和层级选择（兼容旧行为）
        DialogUtils.createMultiInputDialog(
            '添加大纲条目',
            '请输入大纲条目标题并选择层级',
            ['新大纲条目']
        ).then((values) => {
            if (values && values.length > 0 && values[0].text) {
                const { text, level } = values[0];

                // 创建新的大纲条目
                const newItem = {
                    id: `outline-${Date.now()}`,
                    text: text,
                    level: level,
                    position: { x: 0, y: 0 },
                    elementId: undefined,
                    type: 'text',
                    parentId: null,
                    childrenIds: [],
                    isExpanded: true,
                    weExpanded: true
                };

                // 获取当前大纲数据
                const outlineData = DataManager.getCurrentOutlineData();

                // 添加新条目
                outlineData.elements.push(newItem);

                // 计算父子关系
                const { elements: updatedElements } = TreeManager.calculateParentChildRelations(outlineData.elements);
                outlineData.elements = updatedElements;

                // 保存数据
                DataManager.saveCurrentOutlineData(outlineData);

                // 更新大纲面板
                OutlinePanelManager.updateOutlineContent();

                new Notice(`已添加大纲条目: ${text}`);
            }
        });
    }

    // 处理批量添加的大纲条目
    static processBatchOutlineItems(text: string) {
        const lines = text.split('\n').filter(line => line.trim() !== '');
        const newItems: Array<any> = [];

        lines.forEach((line, index) => {
            // 计算缩进层级
            const indent = line.match(/^\s*/)?.[0] || '';
            const level = Math.floor(indent.length / 2) + 1; // 每2个空格一级
            const text = line.trim();

            newItems.push({
                id: `outline-${Date.now()}-${index}`,
                text: text,
                level: level,
                position: { x: 0, y: 0 },
                type: 'text',
                parentId: null,
                childrenIds: [],
                isExpanded: true,
                weExpanded: true
            });
        });

        // 获取当前大纲数据
        const outlineData = DataManager.getCurrentOutlineData();

        // 添加新条目
        outlineData.elements.push(...newItems);

        // 计算父子关系
        const { elements: updatedElements } = TreeManager.calculateParentChildRelations(outlineData.elements);
        outlineData.elements = updatedElements;

        // 保存数据
        DataManager.saveCurrentOutlineData(outlineData);

        // 更新大纲面板
        OutlinePanelManager.updateOutlineContent();

        new Notice(`已批量添加 ${newItems.length} 个大纲条目`);
    }

    // 展开所有大纲条目
    static expandAllOutlineItems() {
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            MarkdownOutlineManager.setAllExpanded(true);
            OutlineItemManager.plugin.settings.isAllExpanded = true;
            OutlineItemManager.plugin.saveSettings();
            OutlinePanelManager.updateOutlineContent();
            new Notice('已展开所有大纲条目');
            return;
        }

        // 获取当前大纲数据
        const outlineData = DataManager.getCurrentOutlineData();

        // 展开所有条目
        const expandedElements = TreeManager.toggleAllElements(outlineData.elements, true);
        outlineData.elements = expandedElements;

        // 保存数据
        DataManager.saveCurrentOutlineData(outlineData);

        // 更新大纲面板
        OutlinePanelManager.updateOutlineContent();

        // 更新展开/折叠状态
        OutlineItemManager.plugin.settings.isAllExpanded = true;
        OutlineItemManager.plugin.saveSettings();

        new Notice('已展开所有大纲条目');
    }

    // 折叠所有大纲条目
    // silent 用于面板初始化时还原折叠状态：不弹提示、不刷新面板（由创建流程统一渲染）
    static collapseAllOutlineItems(silent: boolean = false) {
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            MarkdownOutlineManager.setAllExpanded(false);
            OutlineItemManager.plugin.settings.isAllExpanded = false;
            if (silent) {
                return;
            }
            OutlineItemManager.plugin.saveSettings();
            OutlinePanelManager.updateOutlineContent();
            new Notice('已折叠所有大纲条目');
            return;
        }

        // 初始化时若没有活动文件，无需折叠与保存，避免误报保存失败
        if (silent && !OutlineItemManager.app.workspace.getActiveFile()) {
            return;
        }

        // 获取当前大纲数据
        const outlineData = DataManager.getCurrentOutlineData();

        // 折叠所有条目
        const collapsedElements = TreeManager.toggleAllElements(outlineData.elements, false);
        outlineData.elements = collapsedElements;

        // 保存数据
        DataManager.saveCurrentOutlineData(outlineData);

        // 更新展开/折叠状态
        OutlineItemManager.plugin.settings.isAllExpanded = false;

        if (silent) {
            return;
        }

        OutlineItemManager.plugin.saveSettings();

        // 更新大纲面板
        OutlinePanelManager.updateOutlineContent();

        new Notice('已折叠所有大纲条目');
    }

    // 添加长按拖拽支持
    static addLongPressDragSupport(item: HTMLElement, element: any) {
        let longPressTimer: number | null = null;
        let isDragging = false;
        let touchStartX = 0;
        let touchStartY = 0;

        const clearLongPressTimer = () => {
            if (longPressTimer !== null) {
                window.clearTimeout(longPressTimer);
                longPressTimer = null;
            }
        };

        // 拖拽期间给列表添加标记类，用于关闭条目动画与过渡，避免条目抖动
        const setListDraggingState = (dragging: boolean) => {
            const list = item.parentElement;
            if (list) {
                list.classList.toggle('ex-outline-list-dragging', dragging);
            }
        };

        const endTouchDrag = () => {
            isDragging = false;
            item.classList.remove('dragging');
            setListDraggingState(false);
        };

        // 鼠标事件 - 保留左键长按拖拽
        item.addEventListener('mousedown', (e) => {
            // 只有主按钮（左键）才触发长按
            if ((e as MouseEvent).button !== 0) return;

            // 取消默认拖拽行为
            item.draggable = false;

            // 长按计时器
            longPressTimer = window.setTimeout(() => {
                longPressTimer = null;

                // 触发拖拽
                item.draggable = true;

                // 创建自定义拖拽事件
                const dragEvent = new DragEvent('dragstart', {
                    bubbles: true,
                    cancelable: true,
                    dataTransfer: new DataTransfer()
                });

                // 设置拖拽数据
                if (dragEvent.dataTransfer) {
                    dragEvent.dataTransfer.setData('text/plain', element.id);
                }

                // 触发拖拽事件
                item.dispatchEvent(dragEvent);

                // 添加拖拽样式
                item.classList.add('dragging');
                setListDraggingState(true);
                isDragging = true;

            }, 500); // 500ms长按触发
        });

        item.addEventListener('mouseup', () => {
            // 清除长按计时器
            clearLongPressTimer();

            // 未进入真实拖拽时，清理长按判定阶段留下的样式
            if (!item.draggable) {
                item.classList.remove('dragging');
                isDragging = false;
                setListDraggingState(false);
            }
        });

        item.addEventListener('mouseleave', () => {
            // 清除长按计时器
            clearLongPressTimer();
        });

        // 触摸事件（移动端支持） - 单指长按拖拽
        // 移动端不支持原生 HTML5 拖放，这里改为按触摸坐标手动移动 DOM 节点，再复用排序逻辑提交
        item.addEventListener('touchstart', (e) => {
            // 多指触摸不参与拖拽
            if (e.touches.length !== 1) {
                clearLongPressTimer();
                return;
            }

            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;

            clearLongPressTimer();
            longPressTimer = window.setTimeout(() => {
                longPressTimer = null;
                isDragging = true;

                // 添加拖拽样式
                item.classList.add('dragging');
                setListDraggingState(true);
            }, 500); // 500ms长按触发
        }, { passive: true });

        // 触摸移动：长按判定前视为滚动，长按判定后跟随手指调整位置
        item.addEventListener('touchmove', (e) => {
            const touch = e.touches[0];
            if (!touch) return;

            if (!isDragging) {
                // 位移超过阈值说明用户在滚动列表，取消长按
                if (Math.abs(touch.clientX - touchStartX) > 10 || Math.abs(touch.clientY - touchStartY) > 10) {
                    clearLongPressTimer();
                }
                return;
            }

            // 拖拽中阻止页面滚动
            e.preventDefault();

            const list = item.parentElement;
            if (!list) return;

            // 跟随手指移动拖拽中的条目（复用鼠标拖拽的落点计算）
            OutlinePanelManager.moveDragItem(list, item, touch.clientY);
        }, { passive: false });

        item.addEventListener('touchend', (e) => {
            clearLongPressTimer();

            if (!isDragging) return;

            const list = item.parentElement;
            endTouchDrag();

            // 阻止长按结束后浏览器补发的 click，避免误触发条目聚焦
            e.preventDefault();

            if (!list) return;

            // 复用鼠标拖拽的排序提交逻辑
            OutlinePanelManager.commitDragReorder(list, element.id).catch((error) => {
                new Notice('拖拽排序失败: ' + (error as Error).message);
            });
        });

        item.addEventListener('touchcancel', () => {
            clearLongPressTimer();
            if (isDragging) {
                endTouchDrag();
            }
        });

        // 拖拽结束事件
        item.addEventListener('dragend', () => {
            item.classList.remove('dragging');
            isDragging = false;
            item.draggable = false;
            setListDraggingState(false);
        });

        // 拖拽开始事件（用于设置拖拽数据）
        item.addEventListener('dragstart', (e) => {
            setListDraggingState(true);
            if (e.dataTransfer) {
                e.dataTransfer.setData('text/plain', element.id);
            }
        });
    }

    // 添加双击触发右键菜单支持
    // 移动端连接蓝牙鼠标后右键菜单不易触发，触屏也没有原生长按菜单，统一用双击（触屏为连续两次点按）打开
    static addDoubleTapContextMenuSupport(item: HTMLElement, element: any) {
        const DOUBLE_TAP_DELAY = 300; // 两次点按的最大间隔
        const DOUBLE_TAP_DISTANCE = 30; // 两次点按的最大位移
        let lastTapTime = 0;
        let lastTapX = 0;
        let lastTapY = 0;

        // 鼠标（含蓝牙鼠标）双击
        item.addEventListener('dblclick', (e) => {
            e.preventDefault();
            e.stopPropagation();
            OutlineItemManager.showOutlineItemContextMenu(e, element);
        });

        // 触摸双击：部分移动端 WebView 不派发 dblclick，这里手动识别
        item.addEventListener('touchend', (e) => {
            if (e.touches.length > 0) return;

            const touch = e.changedTouches[0];
            if (!touch) return;

            const now = Date.now();
            const isDoubleTap = now - lastTapTime <= DOUBLE_TAP_DELAY &&
                Math.abs(touch.clientX - lastTapX) <= DOUBLE_TAP_DISTANCE &&
                Math.abs(touch.clientY - lastTapY) <= DOUBLE_TAP_DISTANCE;

            lastTapTime = isDoubleTap ? 0 : now;
            lastTapX = touch.clientX;
            lastTapY = touch.clientY;

            if (!isDoubleTap) return;

            e.preventDefault();
            OutlineItemManager.showOutlineItemContextMenu(
                { clientX: touch.clientX, clientY: touch.clientY },
                element
            );
        });
    }

    // 切换大纲条目展开/折叠状态
    static toggleOutlineItemExpand(elementId: string) {
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            MarkdownOutlineManager.toggleExpand(elementId);
            OutlinePanelManager.updateOutlineContent();
            // 同步后的全局展开状态需要持久化
            OutlineItemManager.plugin.saveSettings();
            return;
        }

        // 获取当前大纲数据
        const outlineData = DataManager.getCurrentOutlineData();

        // 找到要切换的元素
        const element = outlineData.elements.find((el: any) => el.id === elementId);
        if (!element) {
            new Notice('未找到要切换的元素');
            return;
        }

        // 切换展开状态
        const newExpandedState = !element.isExpanded;

        // 更新展开状态
        const updatedElements = TreeManager.updateElementExpandedState(
            outlineData.elements,
            elementId,
            newExpandedState
        );

        // 更新大纲数据
        outlineData.elements = updatedElements;

        // 保存数据
        DataManager.saveCurrentOutlineData(outlineData);

        // 更新大纲面板
        OutlinePanelManager.updateOutlineContent();

        // 同步后的全局展开状态需要持久化
        OutlineItemManager.plugin.saveSettings();
    }

    // 显示大纲条目的右键菜单
    static showOutlineItemContextMenu(position: { clientX: number; clientY: number }, element: any) {
        // 双击已用于弹出菜单，取消可能挂起的单击聚焦
        OutlineItemManager.cancelPendingItemClick();

        // 短时间内重复触发时忽略，避免双击时叠加出多个菜单
        const now = Date.now();
        if (now - OutlineItemManager.lastContextMenuTime < 400) {
            return;
        }
        OutlineItemManager.lastContextMenuTime = now;

        // 创建菜单
        const menu = document.createElement('div');
        menu.className = 'ex-outline-context-menu';
        menu.style.left = `${position.clientX}px`;
        menu.style.top = `${position.clientY}px`;

        // 添加编辑选项
        const editItem = document.createElement('div');
        editItem.className = 'ex-outline-context-menu-item';
        editItem.textContent = '编辑大纲条目';
        editItem.addEventListener('click', () => {
            OutlineItemManager.editOutlineItem(element.id);
            menu.remove();
        });
        menu.appendChild(editItem);

        // 添加删除选项（Markdown 大纲来自标题，不提供删除）
        if (!element.isMarkdown) {
            const deleteItem = document.createElement('div');
            deleteItem.className = 'ex-outline-context-menu-item';
            deleteItem.textContent = '删除大纲条目';
            deleteItem.addEventListener('click', () => {
                OutlineItemManager.deleteOutlineItem(element.id);
                menu.remove();
            });
            menu.appendChild(deleteItem);
        }

        // 添加分隔线
        const separator = document.createElement('div');
        separator.className = 'ex-outline-context-menu-separator';
        menu.appendChild(separator);

        // 添加提升层级选项
        const increaseLevelItem = document.createElement('div');
        increaseLevelItem.className = 'ex-outline-context-menu-item';
        increaseLevelItem.textContent = '提升层级';
        increaseLevelItem.addEventListener('click', () => {
            OutlineItemManager.changeOutlineItemLevel(element.id, element.level + 1);
            menu.remove();
        });
        menu.appendChild(increaseLevelItem);

        // 添加降低层级选项
        const decreaseLevelItem = document.createElement('div');
        decreaseLevelItem.className = 'ex-outline-context-menu-item';
        decreaseLevelItem.textContent = '降低层级';
        decreaseLevelItem.addEventListener('click', () => {
            OutlineItemManager.changeOutlineItemLevel(element.id, element.level - 1);
            menu.remove();
        });
        menu.appendChild(decreaseLevelItem);

        // 添加到文档
        document.body.appendChild(menu);

        // 点击外部关闭菜单
        setTimeout(() => {
            const handleClickOutside = () => {
                menu.remove();
                document.removeEventListener('click', handleClickOutside);
            };
            document.addEventListener('click', handleClickOutside);
        }, 100);
    }

    // 编辑大纲条目
    static editOutlineItem(elementId: string) {
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            const mdElement = MarkdownOutlineManager.getElementById(elementId);
            if (!mdElement) {
                new Notice('未找到要编辑的元素');
                return;
            }

            DialogUtils.createMultiInputDialog(
                '编辑大纲条目',
                '请输入新的标题内容并选择层级',
                [mdElement.text],
                [mdElement.level],
                6
            ).then((values) => {
                if (!values || values.length === 0) {
                    return;
                }
                const { text, level } = values[0];
                let updated = false;

                // 先改标题文本，再改层级，避免后一次修改覆盖前一次结果
                if (text.trim() && text !== mdElement.text) {
                    updated = MarkdownOutlineManager.updateHeadingText(elementId, text) || updated;
                }
                if (level !== mdElement.level) {
                    updated = MarkdownOutlineManager.updateHeadingLevel(elementId, level) || updated;
                }

                if (updated) {
                    new Notice('大纲条目已更新');
                }
                window.setTimeout(() => OutlinePanelManager.updateOutlineContent(), 150);
            });
            return;
        }

        // 获取当前大纲数据
        const outlineData = DataManager.getCurrentOutlineData();

        // 找到要编辑的元素
        const element = outlineData.elements.find((el: any) => el.id === elementId);
        if (!element) {
            new Notice('未找到要编辑的元素');
            return;
        }

        // 创建对话框（同时支持修改标题与层级）
        DialogUtils.createMultiInputDialog(
            '编辑大纲条目',
            '请输入新的大纲条目标题并选择层级',
            [element.text],
            [element.level],
            5
        ).then((values) => {
            if (!values || values.length === 0) {
                return;
            }

            const { text, level } = values[0];
            if (!text.trim()) {
                return;
            }

            // 更新元素文本与层级
            element.text = text;
            element.level = Math.min(5, Math.max(1, level));

            // 重新计算父子关系
            const { elements: updatedElements } = TreeManager.calculateParentChildRelations(outlineData.elements);
            outlineData.elements = updatedElements;

            // 保存数据
            DataManager.saveCurrentOutlineData(outlineData);

            // 更新大纲面板
            OutlinePanelManager.updateOutlineContent();

            new Notice('大纲条目已更新');
        });
    }

    // 删除大纲条目
    static deleteOutlineItem(elementId: string) {
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            new Notice('Markdown 大纲来自文档标题，请在文档中删除或修改标题');
            return;
        }

        // 获取当前大纲数据
        const outlineData = DataManager.getCurrentOutlineData();

        // 找到要删除的元素
        const elementIndex = outlineData.elements.findIndex((el: any) => el.id === elementId);
        if (elementIndex === -1) {
            new Notice('未找到要删除的元素');
            return;
        }

        // 获取要删除的元素
        const element = outlineData.elements[elementIndex];

        // 确认删除
        DialogUtils.createConfirmDialog(
            '删除大纲条目',
            `确定要删除大纲条目 "${element.text}" 吗？`,
            '删除'
        ).then((confirmed) => {
            if (confirmed) {
                // 删除元素
                outlineData.elements.splice(elementIndex, 1);

                // 重新计算父子关系
                const { elements: updatedElements } = TreeManager.calculateParentChildRelations(outlineData.elements);
                outlineData.elements = updatedElements;

                // 保存数据
                DataManager.saveCurrentOutlineData(outlineData);

                // 更新大纲面板
                OutlinePanelManager.updateOutlineContent();

                new Notice('大纲条目已删除');
            }
        });
    }

    // 重新排序大纲条目（增强版 - 支持块级拖拽）
    static async reorderOutlineElements(newOrder: string[], isPartialReorder: boolean = false, draggedId?: string) {
        // Markdown 文档：按块重排文档内容
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            await MarkdownOutlineManager.reorder(newOrder, draggedId);
            window.setTimeout(() => OutlinePanelManager.updateOutlineContent(), 150);
            return;
        }

        // 获取当前大纲数据
        const outlineData = DataManager.getCurrentOutlineData();

        if (!newOrder || newOrder.length === 0) {
            throw new Error('新顺序不能为空');
        }

        // 确保父子关系是最新的
        let updatedElements = TreeManager.calculateParentChildRelations(outlineData.elements).elements;

        // 如果是部分重排序，构建完整的块级顺序
        if (isPartialReorder) {
            // 获取当前数据中的可见元素顺序
            const visibleElements = TreeManager.getVisibleElements(updatedElements);
            const visibleIds = visibleElements.map(el => el.id);

            // 构建完整的块级顺序
            const fullOrder: string[] = [];
            const processedIds = new Set<string>();

            // 先添加拖拽后的可见元素
            newOrder.forEach(id => {
                if (!id) return;

                const element = updatedElements.find(el => el.id === id);
                if (!element) return;

                // 获取该元素及其所有后代
                const blockIds = new Set<string>([id]);
                const descendants = TreeManager.getAllChildrenIds(updatedElements, id);
                descendants.forEach(childId => blockIds.add(childId));

                // 按原始顺序提取块内元素
                const blockElements = updatedElements.filter(el => blockIds.has(el.id));

                // 添加到结果中
                blockElements.forEach(el => {
                    if (!processedIds.has(el.id)) {
                        fullOrder.push(el.id);
                        processedIds.add(el.id);
                    }
                });
            });

            // 添加未处理的元素
            updatedElements.forEach(el => {
                if (!processedIds.has(el.id)) {
                    fullOrder.push(el.id);
                    processedIds.add(el.id);
                }
            });

            // 使用完整顺序重排序
            updatedElements = fullOrder.map(id => updatedElements.find(el => el.id === id)!).filter(Boolean);
        } else {
            // 完整重排序
            updatedElements = newOrder.map(id => updatedElements.find(el => el.id === id)!).filter(Boolean);
        }

        // 重新计算父子关系
        const calcResult = TreeManager.calculateParentChildRelations(updatedElements);
        updatedElements = calcResult.elements;

        // 更新大纲数据
        outlineData.elements = updatedElements;

        // 保存数据
        DataManager.saveCurrentOutlineData(outlineData);

        // 更新大纲面板
        OutlinePanelManager.updateOutlineContent();
    }

    // 移动大纲条目（上移或下移）
    static async moveOutlineItem(elementId: string, direction: number) {
        // Markdown 文档：整体移动标题块（含子标题与正文）
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            try {
                await MarkdownOutlineManager.moveBlock(elementId, direction);
                window.setTimeout(() => OutlinePanelManager.updateOutlineContent(), 150);
            } catch (error) {
                new Notice('移动失败: ' + (error as Error).message);
            }
            return;
        }

        // 获取当前大纲数据
        const outlineData = DataManager.getCurrentOutlineData();
        const elements = outlineData.elements;

        // 找到元素索引
        const index = elements.findIndex(el => el.id === elementId);
        if (index === -1) {
            return;
        }

        // 计算新索引
        const newIndex = index + direction;

        // 检查边界条件
        if (newIndex < 0 || newIndex >= elements.length) {
            return;
        }

        // 交换元素位置
        const newElements = [...elements];
        [newElements[index], newElements[newIndex]] = [newElements[newIndex], newElements[index]];

        // 获取新的元素ID顺序
        const newOrder = newElements.map(el => el.id);

        // 调用重排序方法
        await OutlineItemManager.reorderOutlineElements(newOrder, false);
    }

    // 更改大纲条目的层级
    static changeOutlineItemLevel(elementId: string, newLevel: number) {
        // Markdown 文档：直接修改标题的 # 数量
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            if (newLevel < 1) newLevel = 1;
            if (newLevel > 6) newLevel = 6;
            const updated = MarkdownOutlineManager.updateHeadingLevel(elementId, newLevel);
            if (updated) {
                new Notice(`大纲条目层级已更改为 ${newLevel}`);
            }
            window.setTimeout(() => OutlinePanelManager.updateOutlineContent(), 150);
            return;
        }

        // 确保层级有效
        if (newLevel < 1) newLevel = 1;
        if (newLevel > 5) newLevel = 5;

        // 获取当前大纲数据
        const outlineData = DataManager.getCurrentOutlineData();

        // 找到要更改的元素
        const element = outlineData.elements.find((el: any) => el.id === elementId);
        if (!element) {
            return;
        }

        // 更新层级
        element.level = newLevel;

        // 重新计算父子关系
        const { elements: updatedElements } = TreeManager.calculateParentChildRelations(outlineData.elements);
        outlineData.elements = updatedElements;

        // 保存数据
        DataManager.saveCurrentOutlineData(outlineData);

        // 更新大纲面板
        OutlinePanelManager.updateOutlineContent();

        new Notice(`大纲条目层级已更改为 ${newLevel}`);
    }
}
