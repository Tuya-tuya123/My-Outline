// Dialog Utils Module for Excalidraw Outline
// 对话框工具模块
// 功能: 提供自定义输入对话框和确认对话框
// 作者：Tuya-tuya

import { App, Notice } from 'obsidian';

export class DialogUtils {
    private static app: App;
    // 存储对话框位置（使用单独的对象，避免干扰插件设置）
    private static dialogPositions: { [dialogId: string]: { x: number, y: number } } = {};
    // 当前打开的输入对话框
    private static currentInputDialog: { resolve: (value: any) => void, dialog: HTMLElement } | null = null;

    /**
     * 初始化DialogUtils
     * @param app Obsidian应用实例
     */
    static init(app: App): void {
        DialogUtils.app = app;
        // 初始化时从localStorage加载位置数据
        DialogUtils.loadDialogPositions();
    }

    /**
     * 从localStorage加载对话框位置数据
     */
    private static loadDialogPositions(): void {
        try {
            const savedPositions = localStorage.getItem('excalidraw-dialog-positions');
            if (savedPositions) {
                DialogUtils.dialogPositions = JSON.parse(savedPositions);
            }
        } catch (e) {
            console.error("DialogUtils: 加载对话框位置失败:", e);
            new Notice(`加载对话框位置失败: ${e.message}`);
        }
    }

    /**
     * 保存对话框位置到localStorage
     */
    private static saveDialogPositions(): void {
        try {
            localStorage.setItem('excalidraw-dialog-positions', JSON.stringify(DialogUtils.dialogPositions));
        } catch (e) {
            console.error("DialogUtils: 保存对话框位置失败:", e);
            new Notice(`保存对话框位置失败: ${e.message}`);
        }
    }

    /**
     * 创建可拖拽对话框（标题栏与拖拽栏合并）
     * @param dialog 对话框元素
     * @param dialogId 对话框ID
     * @param defaultPosition 默认位置
     * @param title 标题文本
     * @returns 清理函数
     */
    private static createDraggableDialog(
        dialog: HTMLElement,
        dialogId: string,
        defaultPosition: { x: number, y: number },
        title: string
    ): () => void {
        let isDragging = false;
        let dragStartX = 0;
        let dragStartY = 0;
        let dragStartLeft = 0;
        let dragStartTop = 0;
        
        // 创建标题栏（作为拖拽区域）
        const header = document.createElement("div");
        header.style.cursor = "move";
        header.style.position = "relative"; // 改为相对定位
        header.style.borderRadius = "8px 8px 0 0";
        header.style.backgroundColor = "rgba(0, 0, 0, 0.05)";
        header.style.padding = "8px 10px 5px";
        header.style.display = "flex";
        header.style.flexDirection = "column"; // 改为垂直排列
        header.style.alignItems = "flex-start";
        header.style.borderBottom = "1px solid var(--background-modifier-border)";
        
        // 添加标题到标题栏（唯一标题位置）
        const titleEl = document.createElement("div");
        titleEl.textContent = title;
        titleEl.style.fontWeight = "600";
        titleEl.style.fontSize = "20px";
        titleEl.style.color = "var(--text-normal)";
        titleEl.style.flexGrow = "1";
        titleEl.style.pointerEvents = "none";
        titleEl.style.width = "100%";
        titleEl.style.wordWrap = "break-word";
        titleEl.style.overflowWrap = "break-word";
        header.appendChild(titleEl);
        
        // 添加关闭按钮（X图标）
        const closeButton = document.createElement("div");
        closeButton.innerHTML = "&times;";
        closeButton.style.cursor = "pointer";
        closeButton.style.fontSize = "20px";
        closeButton.style.width = "24px";
        closeButton.style.height = "24px";
        closeButton.style.display = "flex";
        closeButton.style.justifyContent = "center";
        closeButton.style.alignItems = "center";
        closeButton.style.borderRadius = "50%";
        closeButton.style.color = "var(--text-muted)";
        closeButton.style.transition = "all 0.2s ease";
        closeButton.style.position = "absolute";
        closeButton.style.top = "10px";
        closeButton.style.right = "15px";
        
        closeButton.addEventListener("mouseenter", () => {
            closeButton.style.backgroundColor = "var(--background-modifier-hover)";
            closeButton.style.color = "var(--text-normal)";
        });
        
        closeButton.addEventListener("mouseleave", () => {
            closeButton.style.backgroundColor = "transparent";
            closeButton.style.color = "var(--text-muted)";
        });
        
        closeButton.addEventListener("click", () => {
            dialog.dispatchEvent(new Event('dialog-cancel'));
        });
        
        // 添加触摸事件支持
        closeButton.addEventListener("touchstart", (e) => {
            // 改变按钮样式
            closeButton.style.backgroundColor = "var(--background-modifier-hover)";
            closeButton.style.color = "var(--text-normal)";
            e.preventDefault(); // 防止触发鼠标事件
        });
        
        closeButton.addEventListener("touchend", (e) => {
            // 恢复按钮样式
            closeButton.style.backgroundColor = "transparent";
            closeButton.style.color = "var(--text-muted)";
            // 触发关闭事件
            dialog.dispatchEvent(new Event('dialog-cancel'));
            e.preventDefault(); // 防止触发鼠标事件
        });
        
        header.appendChild(closeButton);
        dialog.insertBefore(header, dialog.firstChild);
        
        // 设置初始位置
        const savedPosition = DialogUtils.dialogPositions[dialogId] || defaultPosition;
        dialog.style.position = "absolute";
        dialog.style.left = `${savedPosition.x}px`;
        dialog.style.top = `${savedPosition.y}px`;
        
        // 拖拽开始
        const startDrag = (e: MouseEvent | TouchEvent) => {
            // 排除关闭按钮的拖拽功能
            if ((e as MouseEvent).target === closeButton) return;
            if ((e as MouseEvent).target !== header && !header.contains((e as MouseEvent).target as Node)) return;
            
            isDragging = true;
            dragStartX = (e as MouseEvent).clientX || (e as TouchEvent).touches[0].clientX;
            dragStartY = (e as MouseEvent).clientY || (e as TouchEvent).touches[0].clientY;
            dragStartLeft = parseInt(dialog.style.left) || 0;
            dragStartTop = parseInt(dialog.style.top) || 0;
            dialog.style.cursor = "grabbing";
            dialog.style.boxShadow = "0 10px 30px rgba(0,0,0,0.3)";
            e.preventDefault();
            e.stopPropagation();
        };
        
        // 拖拽中
        const onDrag = (e: MouseEvent | TouchEvent) => {
            if (!isDragging) return;
            
            const currentX = (e as MouseEvent).clientX || (e as TouchEvent).touches[0].clientX;
            const currentY = (e as MouseEvent).clientY || (e as TouchEvent).touches[0].clientY;
            
            if (!currentX || !currentY) return;
            
            const newLeft = dragStartLeft + (currentX - dragStartX);
            const newTop = dragStartTop + (currentY - dragStartY);
            
            // 限制在视窗范围内
            const maxX = window.innerWidth - dialog.offsetWidth;
            const maxY = window.innerHeight - dialog.offsetHeight;
            
            dialog.style.left = `${Math.max(0, Math.min(newLeft, maxX))}px`;
            dialog.style.top = `${Math.max(0, Math.min(newTop, maxY))}px`;
            e.preventDefault();
            e.stopPropagation();
        };
        
        // 拖拽结束
        const stopDrag = () => {
            if (!isDragging) return;
            
            isDragging = false;
            dialog.style.cursor = "default";
            dialog.style.boxShadow = "0 4px 12px rgba(0,0,0,0.15)";
            
            // 保存位置
            DialogUtils.dialogPositions[dialogId] = {
                x: parseInt(dialog.style.left) || 0,
                y: parseInt(dialog.style.top) || 0
            };
            DialogUtils.saveDialogPositions();
        };
        
        // 添加事件监听器
        header.addEventListener("mousedown", startDrag);
        document.addEventListener("mousemove", onDrag);
        document.addEventListener("mouseup", stopDrag);
        
        // 触摸设备支持
        header.addEventListener("touchstart", startDrag, { passive: false });
        // passive:false 保证 preventDefault 生效，避免移动端拖动对话框时页面同步滚动
        document.addEventListener("touchmove", onDrag, { passive: false });
        document.addEventListener("touchend", stopDrag);
        
        // 返回清理函数
        return () => {
            header.removeEventListener("mousedown", startDrag);
            document.removeEventListener("mousemove", onDrag);
            document.removeEventListener("mouseup", stopDrag);
            header.removeEventListener("touchstart", startDrag);
            document.removeEventListener("touchmove", onDrag);
            document.removeEventListener("touchend", stopDrag);
        };
    }

    /**
     * 创建自定义输入对话框（支持多个输入框）
     * @param title 对话框标题
     * @param description 对话框描述
     * @param defaultValues 默认值数组，每个元素对应一个输入框
     * @param defaultLevels 默认层级数组，与输入框一一对应（未提供时默认 1 级）
     * @param maxLevel 层级下拉框的最大层级（默认 5）
     * @returns Promise<Array<{text: string, level: number}> | null> 用户输入值和层级数组或null
     */
    static createMultiInputDialog(
        title: string,
        description: string = "",
        defaultValues: string[] = ["新大纲条目"],
        defaultLevels: number[] = [],
        maxLevel: number = 5
    ): Promise<Array<{text: string, level: number}> | null> {
        return new Promise((resolve) => {
            try {
                // 如果已存在对话框，先关闭它
                if (DialogUtils.currentInputDialog) {
                    DialogUtils.currentInputDialog.resolve(null);
                    if (DialogUtils.currentInputDialog.dialog.parentNode) {
                        DialogUtils.currentInputDialog.dialog.remove();
                    }
                    DialogUtils.currentInputDialog = null;
                }
                
                // 创建对话框容器
                const dialog = document.createElement("div");
                dialog.id = "ex-dialog-input";
                dialog.style.position = "fixed";
                dialog.style.backgroundColor = "var(--background-primary)";
                dialog.style.border = "1px solid var(--background-modifier-border)";
                dialog.style.borderRadius = "8px";
                // 复用 Obsidian 层级变量：置于菜单层 --layer-menu（默认 65）之下，
                // 避免移动端 1.16+ 将 <select> 转为 .menu 下拉后被对话框遮挡
                dialog.style.zIndex = "calc(var(--layer-menu, 65) - 1)";
                dialog.style.boxShadow = "0 4px 12px rgba(0,0,0,0.15)";
                dialog.style.minWidth = "225px";
                dialog.style.maxWidth = "300px";
                dialog.style.fontFamily = "var(--font-interface)";
                dialog.style.opacity = "0";
                dialog.style.transition = "opacity 0.2s ease-out";
                // 固定宽度，使用当前最大宽度的四分之三
                dialog.style.width = "300px";
                
                // 添加拖拽功能（标题栏与拖拽栏合并）
                const defaultPosition = {
                    x: window.innerWidth - 400 - 50,
                    y: window.innerHeight - 250 - 50
                };
                
                let cleanupDrag = DialogUtils.createDraggableDialog(
                    dialog,
                    "input-dialog-position",
                    defaultPosition,
                    title // 标题文本（唯一标题）
                );
                
                // 创建内容区域
                const content = document.createElement("div");
                content.style.padding = "15px 20px";
                content.style.paddingTop = "8px";
                
                // 创建描述文本区域
                if (description) {
                    const descriptionEl = document.createElement("div");
                    descriptionEl.textContent = description;
                    descriptionEl.style.fontSize = "18px";
                    descriptionEl.style.color = "var(--text-muted)";
                    descriptionEl.style.marginBottom = "8px";
                    descriptionEl.style.wordWrap = "break-word";
                    content.appendChild(descriptionEl);
                }
                
                // 创建多个输入框和层级选择框
                const inputs: HTMLInputElement[] = [];
                const levelSelects: HTMLSelectElement[] = [];
                
                defaultValues.forEach((defaultValue, index) => {
                    // 创建条目容器
                    const itemContainer = document.createElement("div");
                    itemContainer.style.display = "flex";
                    itemContainer.style.alignItems = "center";
                    itemContainer.style.marginBottom = "10px";
                    itemContainer.style.gap = "10px";
                    
                    // 创建文本输入框
                    const input = document.createElement("input");
                    input.type = "text";
                    input.value = defaultValue;
                    input.style.width = "70%";
                    input.style.height = "36px";
                    input.style.padding = "8px 12px";
                    input.style.border = "1px solid var(--background-modifier-border)";
                    input.style.borderRadius = "4px";
                    input.style.fontSize = "16px";
                    input.style.backgroundColor = "var(--background-primary)";
                    input.style.color = "var(--text-normal)";
                    input.style.fontFamily = "inherit";
                    input.style.boxSizing = "border-box";
                    
                    // 创建层级下拉选择框
                    const levelSelect = document.createElement("select");
                    levelSelect.style.width = "30%";
                    levelSelect.style.height = "36px";
                    levelSelect.style.padding = "8px 12px";
                    levelSelect.style.border = "1px solid var(--background-modifier-border)";
                    levelSelect.style.borderRadius = "4px";
                    levelSelect.style.fontSize = "16px";
                    levelSelect.style.backgroundColor = "var(--background-primary)";
                    levelSelect.style.color = "var(--text-normal)";
                    levelSelect.style.fontFamily = "inherit";
                    levelSelect.style.boxSizing = "border-box";
                    
                    // 添加层级选项
                    const initialLevel = defaultLevels[index] || 1;
                    for (let i = 1; i <= maxLevel; i++) {
                        const option = document.createElement("option");
                        option.value = i.toString();
                        option.textContent = `层级 ${i}`;
                        // 默认选中传入的层级
                        if (i === initialLevel) {
                            option.selected = true;
                        }
                        levelSelect.appendChild(option);
                    }
                    
                    inputs.push(input);
                    levelSelects.push(levelSelect);
                    
                    itemContainer.appendChild(input);
                    itemContainer.appendChild(levelSelect);
                    content.appendChild(itemContainer);
                });
                
                // 按钮容器
                const buttonContainer = document.createElement("div");
                buttonContainer.style.display = "flex";
                buttonContainer.style.justifyContent = "flex-end";
                buttonContainer.style.gap = "8px";
                buttonContainer.style.marginTop = "0px";
                
                // 确定按钮
                const confirmButton = document.createElement("button");
                confirmButton.textContent = "确定";
                confirmButton.style.padding = "6px 12px";
                confirmButton.style.border = "none";
                confirmButton.style.borderRadius = "4px";
                confirmButton.style.backgroundColor = "#007AFF";
                confirmButton.style.color = "var(--text-on-accent)";
                confirmButton.style.fontSize = "18px";
                confirmButton.style.fontWeight = "500";
                confirmButton.style.cursor = "pointer";
                confirmButton.style.minWidth = "80px";
                
                // 取消按钮
                const cancelButton = document.createElement("button");
                cancelButton.textContent = "取消";
                cancelButton.style.padding = "6px 12px";
                cancelButton.style.border = "none";
                cancelButton.style.borderRadius = "4px";
                cancelButton.style.backgroundColor = "#def1ff";
                cancelButton.style.color = "var(--text-normal)";
                cancelButton.style.fontSize = "18px";
                cancelButton.style.fontWeight = "500";
                cancelButton.style.cursor = "pointer";
                cancelButton.style.minWidth = "80px";
                
                buttonContainer.appendChild(cancelButton);
                buttonContainer.appendChild(confirmButton);
                content.appendChild(buttonContainer);
                
                dialog.appendChild(content);
                document.body.appendChild(dialog);
                
                // 保存当前对话框引用
                DialogUtils.currentInputDialog = { resolve, dialog };
                
                // 设置第一个输入框焦点
                setTimeout(() => {
                    dialog.style.opacity = "1";
                    try {
                        if (inputs.length > 0) {
                            inputs[0].focus();
                            inputs[0].select();
                        }
                    } catch (e) {
                        console.error("DialogUtils: 焦点设置失败:", e);
                        new Notice(`焦点设置失败: ${e.message}`);
                    }
                }, 10);
                
                // 移除对话框函数
                const removeDialog = () => {
                    try {
                        dialog.style.opacity = "0";
                        setTimeout(() => {
                            if (dialog.parentNode) {
                                document.body.removeChild(dialog);
                            }
                            if (cleanupDrag) {
                                cleanupDrag();
                            }
                            DialogUtils.currentInputDialog = null;
                        }, 200);
                    } catch (e) {
                        console.error("DialogUtils: 移除对话框失败:", e);
                        new Notice(`移除对话框失败: ${e.message}`);
                        // 强制移除
                        if (dialog.parentNode) {
                            document.body.removeChild(dialog);
                        }
                        DialogUtils.currentInputDialog = null;
                    }
                };
                
                // 确定按钮点击事件
                confirmButton.onclick = () => {
                    try {
                        const values = inputs.map((input, index) => {
                            const text = input.value.trim();
                            const level = parseInt(levelSelects[index].value) || 1;
                            return { text, level };
                        });
                        resolve(values);
                    } catch (e) {
                        console.error("DialogUtils: 确认操作失败:", e);
                        new Notice(`确认操作失败: ${e.message}`);
                        resolve(null);
                    } finally {
                        removeDialog();
                    }
                };
                
                // 取消按钮点击事件
                cancelButton.onclick = () => {
                    resolve(null);
                    removeDialog();
                };
                
                // 处理关闭按钮点击
                dialog.addEventListener('dialog-cancel', () => {
                    resolve(null);
                    removeDialog();
                });
                
                // 输入框按键处理
                inputs.forEach((input, index) => {
                    input.onkeydown = (e) => {
                        try {
                            if (e.key === "Enter") {
                                // Enter键提交
                                const values = inputs.map((input, idx) => {
                                    const text = input.value.trim();
                                    const level = parseInt(levelSelects[idx].value) || 1;
                                    return { text, level };
                                });
                                resolve(values);
                                removeDialog();
                                e.preventDefault();
                            } else if (e.key === "Escape") {
                                resolve(null);
                                removeDialog();
                                e.preventDefault();
                            } else if (e.key === "Tab") {
                                // Tab键切换焦点
                                e.preventDefault();
                                if (e.shiftKey) {
                                    // 上一个输入框
                                    const prevIndex = index > 0 ? index - 1 : inputs.length - 1;
                                    inputs[prevIndex].focus();
                                    inputs[prevIndex].select();
                                } else {
                                    // 下一个输入框
                                    const nextIndex = index < inputs.length - 1 ? index + 1 : 0;
                                    inputs[nextIndex].focus();
                                    inputs[nextIndex].select();
                                }
                            }
                        } catch (e) {
                            console.error("DialogUtils: 按键处理失败:", e);
                            new Notice(`按键处理失败: ${e.message}`);
                            removeDialog();
                        }
                    };
                });
            } catch (e) {
                console.error("DialogUtils: 初始化失败:", e);
                new Notice(`初始化失败: ${e.message}`);
                resolve(null);
            }
        });
    }

    /**
     * 创建自定义输入对话框（使用单行输入框）
     * @param title 对话框标题
     * @param description 对话框描述
     * @param defaultValue 默认值
     * @returns Promise<string | null> 用户输入值或null
     */
    static createMiniInputDialog(title: string, description: string = "", defaultValue: string = ""): Promise<string | null> {
        return new Promise((resolve) => {
            // 复用createMultiInputDialog函数
            DialogUtils.createMultiInputDialog(title, description, [defaultValue])
                .then((values) => {
                    if (values && values.length > 0) {
                        resolve(values[0].text);
                    } else {
                        resolve(null);
                    }
                });
        });
    }

    /**
     * 创建自定义确认对话框
     * @param title 对话框标题
     * @param message 对话框消息
     * @param buttons 按钮文本数组
     * @returns Promise<number | null> 用户点击的按钮索引或null
     */
    static createCustomDialog(title: string, message: string, buttons: Array<string>): Promise<number | null> {
        return new Promise((resolve) => {
            try {
                // 创建遮罩层
                const overlay = document.createElement("div");
                overlay.id = "ex-dialog-overlay";
                overlay.style.position = "fixed";
                overlay.style.top = "0";
                overlay.style.left = "0";
                overlay.style.width = "100%";
                overlay.style.height = "100%";
                overlay.style.backgroundColor = "transparent";
                overlay.style.zIndex = "9998";
                overlay.style.display = "flex";
                overlay.style.justifyContent = "center";
                overlay.style.alignItems = "center";
                
                // 创建对话框容器
                const dialog = document.createElement("div");
                dialog.id = "ex-dialog-confirm";
                dialog.style.position = "relative";
                dialog.style.backgroundColor = "#fcfcfc";
                dialog.style.border = "1px solid var(--background-modifier-border)";
                dialog.style.borderRadius = "8px";
                dialog.style.zIndex = "9999";
                dialog.style.boxShadow = "0 4px 20px rgba(0,0,0,0.3)";
                dialog.style.fontFamily = "var(--font-interface)";
                dialog.style.opacity = "0";
                dialog.style.transition = "opacity 0.2s ease-out";
                
                // 处理对话框宽度
                const buttonArray = Array.isArray(buttons) ? buttons : [];
                if (buttonArray.length === 3) {
                    // 3个按钮时使用原始宽度
                    dialog.style.width = "320px";
                } else if (buttonArray.length === 10) {
                    // 10个按钮时设置适当的宽度，确保两行五列布局不会超出
                    dialog.style.width = "auto";
                    dialog.style.minWidth = "320px";
                    dialog.style.maxWidth = "500px";
                } else {
                    // 其他情况自适应内容
                    dialog.style.width = "fit-content";
                    dialog.style.minWidth = "250px";
                }
                
                // 添加拖拽功能（标题栏与拖拽栏合并）
                const defaultPosition = {
                    x: (window.innerWidth - 320) / 2,
                    y: (window.innerHeight - 200) / 2
                };
                
                // 根据按钮数量生成不同的位置记忆ID，解决不同宽度对话框的挤压问题
                const positionId = `confirm-dialog-position-${buttonArray.length}buttons`;
                
                let cleanupDrag = DialogUtils.createDraggableDialog(
                    dialog,
                    positionId,
                    defaultPosition,
                    title // 标题文本（唯一标题）
                );
                
                // 创建内容区域
                const content = document.createElement("div");
                content.style.padding = "15px";
                content.style.paddingTop = "8px";
                
                // 创建消息文本
                const messageEl = document.createElement("div");
                messageEl.textContent = message;
                messageEl.style.marginBottom = "7px";
                messageEl.style.fontSize = "20px";
                messageEl.style.color = "var(--text-normal)";
                messageEl.style.lineHeight = "1.4";
                messageEl.style.wordWrap = "break-word";
                content.appendChild(messageEl);
                
                // 创建按钮容器
                const buttonContainer = document.createElement("div");
                
                // 根据按钮数量设置不同的布局
                if (buttonArray.length === 10) {
                    // 10个按钮保持两行五列布局
                    buttonContainer.style.display = "grid";
                    buttonContainer.style.gridTemplateColumns = "repeat(5, auto)";
                    buttonContainer.style.gap = "8px";
                    buttonContainer.style.boxSizing = "border-box";
                    buttonContainer.style.marginTop = "0px";
                    buttonContainer.style.justifyItems = "center";
                } else if (buttonArray.length === 4) {
                    buttonContainer.style.display = "grid";
                    buttonContainer.style.gridTemplateColumns = "1fr 1fr";
                    buttonContainer.style.gap = "10px";
                    buttonContainer.style.width = "100%";
                    buttonContainer.style.maxWidth = "300px";
                    buttonContainer.style.margin = "0 auto";
                } else {
                    // 其他情况（包括3个按钮）使用更紧凑的布局
                    buttonContainer.style.display = "flex";
                    buttonContainer.style.justifyContent = "center";
                    buttonContainer.style.gap = "10px";
                    buttonContainer.style.flexWrap = "wrap";
                }
                
                buttonArray.forEach((buttonText, index) => {
                    const button = document.createElement("button");
                    button.textContent = buttonText;
                    button.style.padding = "8px 8px";
                    button.style.borderRadius = "4px";
                    button.style.cursor = "pointer";
                    button.style.fontSize = "18px";
                    button.style.fontWeight = "500";
                    button.style.minWidth = "0";
                    button.style.width = "auto";
                    button.style.whiteSpace = "nowrap";
                    button.style.borderWidth = "1px";
                    button.style.borderStyle = "solid";
                    
                    // 根据Add Box Elements.md脚本要求设置10个按钮的样式
                    if (buttonArray.length === 10) {
                        // 按钮1：基础框 - 边框颜色"#1e1e1e"，背景填充颜色"transparent"
                        if (index === 0) {
                            button.style.borderColor = "#1e1e1e";
                            button.style.backgroundColor = "transparent";
                            button.style.color = "var(--text-normal)";
                        }
                        // 按钮2：灰框 - 边框颜色"#1e1e1e"，背景填充颜色"#c2c2c2"
                        else if (index === 1) {
                            button.style.borderColor = "#1e1e1e";
                            button.style.backgroundColor = "#c2c2c2";
                            button.style.color = "var(--text-normal)";
                        }
                        // 按钮3：灰高亮 - 边框颜色"transparent"，背景填充颜色"#c2c2c2"
                        else if (index === 2) {
                            button.style.borderColor = "transparent";
                            button.style.backgroundColor = "#c2c2c2";
                            button.style.color = "var(--text-normal)";
                        }
                        // 按钮4：红框 - 边框颜色"#1e1e1e"，背景填充颜色"#ff7773"
                        else if (index === 3) {
                            button.style.borderColor = "#1e1e1e";
                            button.style.backgroundColor = "#ff7773";
                            button.style.color = "var(--text-normal)";
                        }
                        // 按钮5：红高亮 - 边框颜色"transparent"，背景填充颜色"#ff7773"
                        else if (index === 4) {
                            button.style.borderColor = "transparent";
                            button.style.backgroundColor = "#ff7773";
                            button.style.color = "var(--text-normal)";
                        }
                        // 按钮6：蓝色 - 边框颜色"transparent"，背景填充颜色"#def1ff"
                        else if (index === 5) {
                            button.style.borderColor = "transparent";
                            button.style.backgroundColor = "#def1ff";
                            button.style.color = "var(--text-normal)";
                        }
                        // 按钮7：橙框 - 边框颜色"#1e1e1e"，背景填充颜色"#ffa57d"
                        else if (index === 6) {
                            button.style.borderColor = "#1e1e1e";
                            button.style.backgroundColor = "#ffa57d";
                            button.style.color = "var(--text-normal)";
                        }
                        // 按钮8：橙高亮 - 边框颜色"transparent"，背景填充颜色"#ffa57d"
                        else if (index === 7) {
                            button.style.borderColor = "transparent";
                            button.style.backgroundColor = "#ffa57d";
                            button.style.color = "var(--text-normal)";
                        }
                        // 按钮9：绿框 - 边框颜色"#1e1e1e"，背景填充颜色"#67c77f"
                        else if (index === 8) {
                            button.style.borderColor = "#1e1e1e";
                            button.style.backgroundColor = "#67c77f";
                            button.style.color = "var(--text-normal)";
                        }
                        // 按钮10：绿高亮 - 边框颜色"transparent"，背景填充颜色"#67c77f"
                        else if (index === 9) {
                            button.style.borderColor = "transparent";
                            button.style.backgroundColor = "#67c77f";
                            button.style.color = "var(--text-normal)";
                        }
                    } else {
                        // 其他数量按钮的默认样式
                        button.style.border = "none";
                        if (index === 0) {
                            button.style.backgroundColor = "#def1ff";
                            button.style.color = "var(--text-normal)";
                        } else if (index === 1) {
                            button.style.backgroundColor = "#87ffbd";
                            button.style.color = "var(--text-normal)";
                        } else if (index === 2) {
                            button.style.backgroundColor = "#007AFF";
                            button.style.color = "#f2ff00";
                        } else if (index === 3) {
                            button.style.backgroundColor = "#ff9e80";
                            button.style.color = "var(--text-normal)";
                        }
                    }
                    
                    button.addEventListener("click", () => {
                        resolve(index);
                        removeDialog();
                    });
                    
                    buttonContainer.appendChild(button);
                });
                
                content.appendChild(buttonContainer);
                dialog.appendChild(content);
                overlay.appendChild(dialog);
                document.body.appendChild(overlay);
                
                // 移除对话框函数
                const removeDialog = () => {
                    try {
                        dialog.style.opacity = "0";
                        document.removeEventListener("keydown", handleEscape);
                        
                        setTimeout(() => {
                            if (overlay.parentNode) {
                                document.body.removeChild(overlay);
                            }
                            if (cleanupDrag) {
                                cleanupDrag();
                            }
                        }, 200);
                    } catch (e) {
                        console.error("DialogUtils: 移除对话框失败:", e);
                        new Notice(`移除对话框失败: ${e.message}`);
                        // 强制移除
                        if (overlay.parentNode) {
                            document.body.removeChild(overlay);
                        }
                    }
                };
                
                // 添加淡入动画
                setTimeout(() => {
                    dialog.style.opacity = "1";
                }, 10);
                
                // 处理关闭按钮点击
                dialog.addEventListener('dialog-cancel', () => {
                    resolve(null);
                    removeDialog();
                });
                
                // 点击遮罩层关闭对话框
                overlay.addEventListener("click", (e) => {
                    if (e.target === overlay) {
                        resolve(null);
                        removeDialog();
                    }
                });
                
                // 添加ESC键关闭功能
                const handleEscape = (e: KeyboardEvent) => {
                    if (e.key === "Escape") {
                        resolve(-1);
                        removeDialog();
                    }
                };
                
                document.addEventListener("keydown", handleEscape);
            } catch (e) {
                console.error("DialogUtils: 初始化失败:", e);
                new Notice(`初始化失败: ${e.message}`);
                resolve(null);
            }
        });
    }

    /**
     * 创建确认对话框
     * @param title 对话框标题
     * @param message 对话框消息
     * @param confirmButtonText 确认按钮文本
     * @returns Promise<boolean> 用户确认结果
     */
    static createConfirmDialog(title: string, message: string, confirmButtonText: string = "确定"): Promise<boolean> {
        return new Promise((resolve) => {
            try {
                // 创建遮罩层
                const overlay = document.createElement("div");
                overlay.id = "ex-dialog-overlay";
                overlay.style.position = "fixed";
                overlay.style.top = "0";
                overlay.style.left = "0";
                overlay.style.width = "100%";
                overlay.style.height = "100%";
                overlay.style.backgroundColor = "transparent"; // 设置遮罩背景为透明
                overlay.style.zIndex = "9998";
                overlay.style.display = "flex";
                overlay.style.justifyContent = "center";
                overlay.style.alignItems = "center";
                
                // 创建对话框容器
                const dialog = document.createElement("div");
                dialog.id = "ex-dialog-confirm";
                dialog.style.position = "relative";
                dialog.style.backgroundColor = "var(--background-primary)";
                dialog.style.border = "1px solid var(--background-modifier-border)";
                dialog.style.borderRadius = "8px";
                dialog.style.zIndex = "9999";
                dialog.style.boxShadow = "0 4px 20px rgba(0,0,0,0.3)";
                dialog.style.fontFamily = "var(--font-interface)";
                dialog.style.opacity = "0";
                dialog.style.transition = "opacity 0.2s ease-out";
                dialog.style.minWidth = "250px";
                dialog.style.maxWidth = "400px";
                
                // 添加拖拽功能（标题栏与拖拽栏合并）
                const defaultPosition = {
                    x: (window.innerWidth - 300) / 2,
                    y: (window.innerHeight - 150) / 2
                };
                
                let cleanupDrag = DialogUtils.createDraggableDialog(
                    dialog,
                    "simple-confirm-dialog-position",
                    defaultPosition,
                    title
                );
                
                // 创建内容区域
                const content = document.createElement("div");
                content.style.padding = "15px";
                content.style.paddingTop = "8px";
                
                // 创建消息文本
                const messageEl = document.createElement("div");
                messageEl.textContent = message;
                messageEl.style.marginBottom = "15px";
                messageEl.style.fontSize = "16px";
                messageEl.style.color = "var(--text-normal)";
                messageEl.style.lineHeight = "1.4";
                messageEl.style.wordWrap = "break-word";
                content.appendChild(messageEl);
                
                // 创建按钮容器
                const buttonContainer = document.createElement("div");
                buttonContainer.style.display = "flex";
                buttonContainer.style.justifyContent = "flex-end";
                buttonContainer.style.gap = "10px";
                
                // 取消按钮
                const cancelButton = document.createElement("button");
                cancelButton.textContent = "取消";
                cancelButton.style.padding = "6px 12px";
                cancelButton.style.border = "none";
                cancelButton.style.borderRadius = "4px";
                cancelButton.style.backgroundColor = "#def1ff";
                cancelButton.style.color = "var(--text-normal)";
                cancelButton.style.fontSize = "16px";
                cancelButton.style.cursor = "pointer";
                
                // 确认按钮
                const confirmButton = document.createElement("button");
                confirmButton.textContent = confirmButtonText;
                confirmButton.style.padding = "6px 12px";
                confirmButton.style.border = "none";
                confirmButton.style.borderRadius = "4px";
                confirmButton.style.backgroundColor = "#ff7773";
                confirmButton.style.color = "var(--text-normal)";
                confirmButton.style.fontSize = "16px";
                confirmButton.style.cursor = "pointer";
                
                buttonContainer.appendChild(cancelButton);
                buttonContainer.appendChild(confirmButton);
                content.appendChild(buttonContainer);
                
                dialog.appendChild(content);
                overlay.appendChild(dialog);
                document.body.appendChild(overlay);
                
                // 移除对话框函数
                const removeDialog = () => {
                    try {
                        dialog.style.opacity = "0";
                        document.removeEventListener("keydown", handleKeydown);
                        
                        setTimeout(() => {
                            if (overlay.parentNode) {
                                document.body.removeChild(overlay);
                            }
                            if (cleanupDrag) {
                                cleanupDrag();
                            }
                        }, 200);
                    } catch (e) {
                        console.error("DialogUtils: 移除对话框失败:", e);
                        new Notice(`移除对话框失败: ${e.message}`);
                        // 强制移除
                        if (overlay.parentNode) {
                            document.body.removeChild(overlay);
                        }
                    }
                };
                
                // 确认按钮点击事件
                confirmButton.onclick = () => {
                    resolve(true);
                    removeDialog();
                };
                
                // 取消按钮点击事件
                cancelButton.onclick = () => {
                    resolve(false);
                    removeDialog();
                };
                
                // 处理关闭按钮点击
                dialog.addEventListener('dialog-cancel', () => {
                    resolve(false);
                    removeDialog();
                });
                
                // 点击遮罩层关闭
                overlay.onclick = (e) => {
                    if (e.target === overlay) {
                        resolve(false);
                        removeDialog();
                    }
                };
                
                // 添加ESC键关闭功能和Enter键确认功能
                const handleKeydown = (e: KeyboardEvent) => {
                    if (e.key === "Escape") {
                        resolve(false);
                        removeDialog();
                    } else if (e.key === "Enter") {
                        resolve(true);
                        removeDialog();
                    }
                };
                
                document.addEventListener("keydown", handleKeydown);
                
                // 添加淡入动画
                setTimeout(() => {
                    dialog.style.opacity = "1";
                }, 10);
            } catch (e) {
                console.error("DialogUtils: 确认对话框初始化失败:", e);
                new Notice(`确认对话框初始化失败: ${e.message}`);
                resolve(false);
            }
        });
    }

    /**
     * 清理DialogUtils资源
     */
    static cleanup(): void {
        // 此处可添加清理逻辑
    }
}
