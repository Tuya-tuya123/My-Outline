import { App, Editor, MarkdownView, Modal, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian';

// 导入TreeManager模块
import { TreeManager } from './src/treeManager';
// 导入DialogUtils模块
import { DialogUtils } from './src/dialogUtils';
// 导入ExcalidrawInteraction模块
import { ExcalidrawInteraction } from './src/excalidrawInteraction';
// 导入OutlinePanelManager模块
import { OutlinePanelManager } from './src/outlinePanel';
// 导入DataManager模块
import { DataManager } from './src/dataManager';
// 导入FloatingButtonManager模块
import { FloatingButtonManager } from './src/floatingButton';
// 导入ListenerManager模块
import { ListenerManager } from './src/listenerManager';
// 导入OutlineItemManager模块
import { OutlineItemManager } from './src/outlineItemManager';
// 导入MarkdownOutlineManager模块
import { MarkdownOutlineManager } from './src/markdownOutlineManager';
import { TooltipManager } from './src/tooltipManager';
// 导入OutlineSearchManager模块
import { OutlineSearchManager } from './src/outlineSearchManager';

// 插件设置接口
interface ExcalidrawOutlineSettings {
    // 保存各文件的大纲数据
    fileOutlines: {
        [filePath: string]: {
            elements: Array<{
                id: string;
                text: string;
                level: number;
                position: any;
                type: string;
                parentId: string | null;
                childrenIds: string[];
                isExpanded: boolean;
                weExpanded: boolean;
                excalidrawElement?: any; // 添加Excalidraw元素引用
                elementId?: string; // 保存元素的真实ID，确保聚焦时能正确找到元素
            }>;
        };
    };
    // 悬浮按钮位置
    floatingButtonPosition: {
        x: number;
        y: number;
    };
    // 大纲面板位置和尺寸
    outlinePanelPosition: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    // 全局展开/折叠状态
    isAllExpanded: boolean;
    // 大纲面板垂直滚动位置
    outlineScrollTop: number;
    // Markdown 大纲条目展开/折叠状态，key 为 "文件路径|标题ID"
    markdownExpandState: Record<string, boolean>;
    // 悬浮按钮显示状态
    isFloatingButtonVisible: boolean;
    // 快捷键设置
    topButtonHotkey: string; // 上半部分按钮快捷键
    bottomButtonHotkey: string; // 下半部分按钮快捷键
    toggleButtonVisibilityHotkey: string; // 切换悬浮按钮显示/隐藏的快捷键
    // 大纲搜索范围：current 仅当前文件 / all 全部文件
    outlineSearchScope: 'current' | 'all';
}

// 默认设置
const DEFAULT_SETTINGS: ExcalidrawOutlineSettings = {
    fileOutlines: {},
    floatingButtonPosition: {
        x: 100,
        y: 100
    },
    outlinePanelPosition: {
        x: window.innerWidth - 320,
        y: 100,
        width: 320,
        height: 400
    },
    isAllExpanded: true,
    outlineScrollTop: 0,
    markdownExpandState: {},
    isFloatingButtonVisible: true,
    topButtonHotkey: 'Alt+S', // 上半部分按钮默认快捷键Alt+S
    bottomButtonHotkey: 'Alt+A', // 下半部分按钮默认快捷键Alt+A
    toggleButtonVisibilityHotkey: 'Alt+D', // 悬浮按钮隐藏/显示默认快捷键Alt+D
    outlineSearchScope: 'current' // 默认只搜索当前文件
};

export default class ExcalidrawOutlinePlugin extends Plugin {
    settings: ExcalidrawOutlineSettings;
    // 数据迁移标志
    dataMigrated: boolean = false;
    // 当前活动的Excalidraw视图
    activeExcalidrawView: any = null;

    async onload() {

        await this.loadSettings();
        
        // 初始化TreeManager

        TreeManager.init();
        
        // 初始化DialogUtils

        DialogUtils.init(this.app);
        
        // 初始化ExcalidrawInteraction
        ExcalidrawInteraction.init(this.app);
        
        // 初始化MarkdownOutlineManager
        MarkdownOutlineManager.init(this.app, this);
        
        // 初始化OutlinePanelManager
            OutlinePanelManager.init(this.app, this);
            
            // 初始化DataManager
            DataManager.init(this.app, this);
            
            // 初始化FloatingButtonManager
            FloatingButtonManager.init(this.app, this);
            
            // 初始化ListenerManager
            ListenerManager.init(this.app, this);
            
            // 初始化OutlineItemManager
            OutlineItemManager.init(this.app, this);
            
            // 初始化OutlineSearchManager
            OutlineSearchManager.init(this.app, this);
            
            // 数据迁移
            await DataManager.migrateData();
        
        // 添加命令
        this.addCommands();
        
        // 监听Excalidraw视图
        ListenerManager.listenToExcalidrawViews();
        
        // 初始化悬浮按钮
        FloatingButtonManager.initFloatingButton();
        
        // 注册设置面板
        this.addSettingTab(new ExcalidrawOutlineSettingTab(this.app, this));
        
        // 设置文件重命名和删除监听器
        ListenerManager.setupFileListeners();
    }

    onunload() {

        // 清理大纲面板
        OutlinePanelManager.removeOutlinePanel();
        // 清理悬浮按钮
        FloatingButtonManager.removeFloatingButton();
        // 清理事件监听器
            TreeManager.cleanup();
            DialogUtils.cleanup();
            ExcalidrawInteraction.cleanup();
            MarkdownOutlineManager.cleanup();
            OutlinePanelManager.cleanup();
            DataManager.cleanup();
            FloatingButtonManager.cleanup();
            // 清理工具提示
            TooltipManager.cleanup();
            // 清理文件监听器
            ListenerManager.cleanupFileListeners();
            ListenerManager.cleanup();
    }

    async loadSettings() {

        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    }

    async saveSettings() {

        await this.saveData(this.settings);
    }

    // 解析快捷键字符串为Obsidian格式
    private parseHotkey(hotkeyString: string): { modifiers: ('Alt' | 'Ctrl' | 'Cmd' | 'Shift')[], key: string } | null {
        if (!hotkeyString || hotkeyString.trim() === '') {
            return null;
        }
        
        const parts = hotkeyString.trim().split('+');
        if (parts.length < 1) {
            return null;
        }
        
        const key = parts.pop()?.trim().toLowerCase() || '';
        if (!key) {
            return null;
        }
        
        // 过滤并转换为合法的Modifier类型
        const modifiers = parts
            .map(mod => mod.trim().toLowerCase())
            .map(mod => {
                switch (mod) {
                    case 'alt': return 'Alt';
                    case 'ctrl': return 'Ctrl';
                    case 'cmd': return 'Cmd';
                    case 'shift': return 'Shift';
                    default: return null;
                }
            })
            .filter((mod): mod is 'Alt' | 'Ctrl' | 'Cmd' | 'Shift' => mod !== null);
        
        return {
            modifiers,
            key
        };
    }
    
    // 添加命令
    addCommands() {

        
        // 解析快捷键
        const topHotkey = this.parseHotkey(this.settings.topButtonHotkey);
        const bottomHotkey = this.parseHotkey(this.settings.bottomButtonHotkey);
        const toggleVisibilityHotkey = this.parseHotkey(this.settings.toggleButtonVisibilityHotkey);
        
        // 打开/关闭大纲面板命令
        this.addCommand({
            id: 'toggle-outline-panel',
            name: '打开/关闭大纲面板',
            callback: () => {
                OutlinePanelManager.toggleOutlinePanel();
            },
            hotkeys: topHotkey ? [topHotkey as any] : undefined
        });
        
        // 添加大纲条目命令
        this.addCommand({
            id: 'add-outline-item',
            name: '添加大纲条目',
            callback: () => {
                OutlineItemManager.showAddOutlineMenu();
            },
            hotkeys: bottomHotkey ? [bottomHotkey as any] : undefined
        });
        
        // 批量添加大纲条目命令
        this.addCommand({
            id: 'batch-add-outline-items',
            name: '批量添加大纲条目',
            callback: () => {
                OutlineItemManager.showAddOutlineMenu();
            }
        });
        
        // 展开所有大纲条目
        this.addCommand({
            id: 'expand-all-outline-items',
            name: '展开所有大纲条目',
            callback: () => {
                OutlineItemManager.expandAllOutlineItems();
            }
        });
        
        // 折叠所有大纲条目
        this.addCommand({
            id: 'collapse-all-outline-items',
            name: '折叠所有大纲条目',
            callback: () => {
                OutlineItemManager.collapseAllOutlineItems();
            }
        });
        
        // 切换悬浮按钮可见性命令
        this.addCommand({
            id: 'toggle-floating-button-visibility',
            name: '切换悬浮按钮可见性',
            callback: () => {
                FloatingButtonManager.toggleFloatingButtonVisibility();
            },
            hotkeys: toggleVisibilityHotkey ? [toggleVisibilityHotkey as any] : undefined
        });
    }

    // 聚焦到对应的Excalidraw元素
    focusExcalidrawElement(elementId: string) {
        // Markdown 文档：聚焦到对应标题
        const activeFile = this.app.workspace.getActiveFile();
        if (activeFile && activeFile.extension === 'md' && !activeFile.name.includes('.excalidraw')) {
            const mdElement = MarkdownOutlineManager.getElementById(elementId);
            if (mdElement) {
                MarkdownOutlineManager.focusHeading(mdElement);
            }
            return;
        }

        // 获取当前Excalidraw视图
        const activeView = ExcalidrawInteraction.getActiveExcalidrawView();
        if (!activeView) {
            new Notice('未找到活动的Excalidraw视图', 2000);
            return;
        }
        
        try {
            // 获取Excalidraw API
            const excalidrawAPI = (activeView as any).excalidrawAPI;
            if (excalidrawAPI) {
                // 核心逻辑：确保设置到活动视图
                if (typeof excalidrawAPI.setView === 'function') {
                    excalidrawAPI.setView('active');

                }
                
                // 获取所有元素
                let allElements = [];
                if (typeof excalidrawAPI.getViewElements === 'function') {
                    // 优先使用getViewElements获取当前视图元素
                    allElements = excalidrawAPI.getViewElements();

                } else if (typeof excalidrawAPI.getSceneElements === 'function') {
                    // 回退使用getSceneElements获取所有场景元素
                    allElements = excalidrawAPI.getSceneElements();

                }
                
                // 核心逻辑：通过ID查找对应的元素
                const targetElement = allElements.find((el: any) => el.id === elementId);
                
                if (targetElement) {
                    try {
                        // 1. 先选中元素
                        if (typeof excalidrawAPI.updateScene === 'function') {
                            const selectedIds: Record<string, boolean> = {};
                            selectedIds[targetElement.id] = true;
                            
                            excalidrawAPI.updateScene({
                                appState: {
                                    selectedElementIds: selectedIds
                                }
                            });
                        } 
                        // 备选方案：使用传统的选中方法
                        else if (typeof excalidrawAPI.selectElementsInView === 'function') {
                            excalidrawAPI.selectElementsInView([targetElement]);
                        } else if (typeof excalidrawAPI.updateSelectedElements === 'function') {
                            excalidrawAPI.updateSelectedElements([targetElement], true);
                        } else if (typeof excalidrawAPI.setSelectedElements === 'function') {
                            excalidrawAPI.setSelectedElements([targetElement], true);
                        }
                        
                        // 2. 然后缩放视图到合适比例
                        if (typeof excalidrawAPI.viewZoomToElements === 'function') {
                            // 兼容旧版API，该方法可能同时包含选中和缩放功能
                            excalidrawAPI.viewZoomToElements(true, [targetElement]);
                        } else if (typeof excalidrawAPI.zoomToFit === 'function') {
                            // 正确的缩放方法：zoomToFit(elements, maxZoom, margin)
                            excalidrawAPI.zoomToFit([targetElement], 2, 0.1);
                            
                            // 缩放后重新选中元素，因为zoomToFit可能会清除选中状态
                            if (typeof excalidrawAPI.updateScene === 'function') {
                                const selectedIds: Record<string, boolean> = {};
                                selectedIds[targetElement.id] = true;
                                
                                excalidrawAPI.updateScene({
                                    appState: {
                                        selectedElementIds: selectedIds
                                    }
                                });
                            }
                        } else if (typeof excalidrawAPI.zoomToContent === 'function') {
                            excalidrawAPI.zoomToContent([targetElement]);
                        } else if (typeof excalidrawAPI.scrollToContent === 'function') {
                            excalidrawAPI.scrollToContent([targetElement]);
                        }
                        
                        new Notice('已聚焦到对应的Excalidraw元素', 1000);
                    } catch (focusError) {
                        console.error('[Excalidraw大纲插件] 操作元素时出错:', focusError);
                        new Notice('操作元素时出错，请重试', 2000);
                    }
                } else {
                    console.log('[Excalidraw大纲插件] 未找到对应的Excalidraw元素，尝试使用elementId字段');
                    
                    // 获取当前大纲数据，检查是否有条目关联了该元素ID
                    const outlineData = DataManager.getCurrentOutlineData();
                    const outlineItem = outlineData.elements.find((item: any) => 
                        item.id === elementId || item.elementId === elementId
                    );
                    
                    if (outlineItem) {

                        
                        // 使用elementId字段重新查找
                        if (outlineItem.elementId) {
                            const elementById = allElements.find((el: any) => el.id === outlineItem.elementId);
                            if (elementById) {
                                // 1. 先选中元素
                                if (typeof excalidrawAPI.updateScene === 'function') {
                                    const selectedIds: Record<string, boolean> = {};
                                    selectedIds[elementById.id] = true;
                                    
                                    excalidrawAPI.updateScene({
                                        appState: {
                                            selectedElementIds: selectedIds
                                        }
                                    });
                                } 
                                // 备选方案：使用传统的选中方法
                                else if (typeof excalidrawAPI.selectElementsInView === 'function') {
                                    excalidrawAPI.selectElementsInView([elementById]);
                                } else if (typeof excalidrawAPI.updateSelectedElements === 'function') {
                                    excalidrawAPI.updateSelectedElements([elementById], true);
                                } else if (typeof excalidrawAPI.setSelectedElements === 'function') {
                                    excalidrawAPI.setSelectedElements([elementById], true);
                                }
                                
                                // 2. 然后缩放视图到合适比例
                                if (typeof excalidrawAPI.viewZoomToElements === 'function') {
                                    // 兼容旧版API，该方法可能同时包含选中和缩放功能
                                    excalidrawAPI.viewZoomToElements(true, [elementById]);
                                } else if (typeof excalidrawAPI.zoomToFit === 'function') {
                                    // 正确的缩放方法：zoomToFit(elements, maxZoom, margin)
                                    excalidrawAPI.zoomToFit([elementById], 2, 0.1);
                                    
                                    // 缩放后重新选中元素，因为zoomToFit可能会清除选中状态
                                    if (typeof excalidrawAPI.updateScene === 'function') {
                                        const selectedIds: Record<string, boolean> = {};
                                        selectedIds[elementById.id] = true;
                                        
                                        excalidrawAPI.updateScene({
                                            appState: {
                                                selectedElementIds: selectedIds
                                            }
                                        });
                                    }
                                } else if (typeof excalidrawAPI.zoomToContent === 'function') {
                                    excalidrawAPI.zoomToContent([elementById]);
                                } else if (typeof excalidrawAPI.scrollToContent === 'function') {
                                    excalidrawAPI.scrollToContent([elementById]);
                                }
                                
                                new Notice('已聚焦到对应的Excalidraw元素', 1000);
                                return;
                            }
                        }
                    }
                    
                    // 如果所有方法都失败，显示提示
                    new Notice('未找到对应的Excalidraw元素', 2000);
                }
            } else {
                new Notice('未找到Excalidraw API，无法聚焦元素', 2000);
            }
        } catch (e) {
            console.error('[Excalidraw大纲插件] 聚焦到元素失败:', e);
            new Notice('聚焦元素时出错，请重试', 2000);
        }
    }

    }

// 设置面板类
class ExcalidrawOutlineSettingTab extends PluginSettingTab {
    plugin: ExcalidrawOutlinePlugin;

    constructor(app: App, plugin: ExcalidrawOutlinePlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display(): void {
        const {containerEl} = this;
        containerEl.empty();
        
        containerEl.createEl('h2', {text: 'Excalidraw大纲插件设置'});
        
        // 添加插件说明
        containerEl.createEl('p', {
            text: '这是一个为Excalidraw设计的大纲插件，用于创建和管理Excalidraw中的大纲。',
            cls: 'setting-item-description'
        });
        
       containerEl.createEl("p", { text: "作者：" }).createEl("a", {
      text: "Tuya-Tuya",
      href: "https://www.bilibili.com/video/BV1eBhBzfEFf/?spm_id_from=333.1387.homepage.video_card.click",
    });
       
        // 添加分隔线
        containerEl.createEl('hr', {cls: 'setting-divider'});
       
        // 添加快捷键设置
        containerEl.createEl('h2', {text: '快捷键设置'});
        containerEl.createEl('p', {
            text: '修改快捷键后需要重启插件才可生效。'
        });
        
        // 上半部分按钮快捷键设置
        new Setting(containerEl)
            .setName('圆形悬浮按钮-上半部分')
            .setDesc('用于打开/关闭大纲面板的快捷键')
            .addText(text => text
                .setPlaceholder('例如: Ctrl+Shift+O')
                .setValue(this.plugin.settings.topButtonHotkey)
                .onChange(async (value) => {
                    this.plugin.settings.topButtonHotkey = value;
                    await this.plugin.saveSettings();
                    new Notice('快捷键已保存，需要重启插件才可生效');
                })
            );
        
        // 下半部分按钮快捷键设置
        new Setting(containerEl)
            .setName('圆形悬浮按钮-下半部分')
            .setDesc('用于添加大纲条目的快捷键')
            .addText(text => text
                .setPlaceholder('例如: Alt+A')
                .setValue(this.plugin.settings.bottomButtonHotkey)
                .onChange(async (value) => {
                    this.plugin.settings.bottomButtonHotkey = value;
                    await this.plugin.saveSettings();
                    new Notice('快捷键已保存，需要重启插件才可生效');
                })
            );
        
        // 切换悬浮按钮可见性快捷键设置
        new Setting(containerEl)
            .setName('圆形悬浮按钮-显示/隐藏')
            .setDesc('用于切换悬浮按钮显示/隐藏状态的快捷键')
            .addText(text => text
                .setPlaceholder('例如: Alt+D')
                .setValue(this.plugin.settings.toggleButtonVisibilityHotkey)
                .onChange(async (value) => {
                    this.plugin.settings.toggleButtonVisibilityHotkey = value;
                    await this.plugin.saveSettings();
                    new Notice('快捷键已保存，需要重启插件才可生效');
                })
            );
        
        // 圆形悬浮按钮显示/隐藏开关设置
        new Setting(containerEl)
            .setName('圆形悬浮按钮-显示/隐藏')
            .setDesc('控制圆形悬浮按钮的显示/隐藏状态')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.isFloatingButtonVisible)
                .onChange(async (value) => {
                    this.plugin.settings.isFloatingButtonVisible = value;
                    await this.plugin.saveSettings();
                    FloatingButtonManager.updateFloatingButtonVisibility();
                    new Notice(value ? '悬浮按钮已显示' : '悬浮按钮已隐藏');
                })
            );
        
        // 在用于添加大纲条目的快捷键下方添加分隔线
        containerEl.createEl('hr', {cls: 'setting-divider'});
        
        // 添加数据管理说明
        containerEl.createEl('h2', {text: '数据管理'});
        containerEl.createEl('p', {
            text: '大纲数据保存在插件设置中，会自动与Obsidian同步。'
        });
        
        // 添加大纲数据导入导出按钮
        new Setting(containerEl)
            .setName('大纲数据的导入与导出')
            .setDesc('导入或导出大纲数据，左侧按钮为导入，右侧按钮为导出。')
            .addButton(btn => btn
                .setButtonText('导入数据')
                .setIcon('download')
                .setClass('excalidraw-outline-import-btn')
                .onClick(async () => {
                    await DataManager.importOutlineData();
                })
            )
            .addButton(btn => btn
                .setButtonText('导出数据')
                .setIcon('upload')
                .setClass('excalidraw-outline-export-btn')
                .onClick(async () => {
                    await DataManager.exportOutlineData();
                })
            );
        
        
        // 添加重置设置按钮
        new Setting(containerEl)
            .setName('重置插件')
            .setDesc('将所有设置恢复为默认值，包括删除储存在插件中的所有大纲数据，请先导出备份。')
            .addButton(btn => btn
                .setButtonText('重置')
                .setWarning()
                .onClick(() => {
                    const modal = new Modal(this.app);
                    modal.titleEl.setText('重置插件');
                    modal.contentEl.createEl('p', {
                        text: '确认重置插件，将所有设置恢复为默认值，包括删除储存在插件中的所有大纲数据，请先导出备份。'
                    });
                    
                    const buttonContainer = modal.contentEl.createDiv({ cls: 'modal-button-container' });
                    
                    buttonContainer.createEl('button', { text: '取消' })
                        .addEventListener('click', () => modal.close());
                    
                    const confirmButton = buttonContainer.createEl('button', {
                        text: '确认重置',
                        cls: 'mod-warning'
                    });
                    confirmButton.addEventListener('click', async () => {
                        modal.close();
                        
                        // 先关闭面板，避免关闭时把旧滚动位置写回设置
                        OutlinePanelManager.removeOutlinePanel();
                        
                        // 深拷贝默认设置，避免与 DEFAULT_SETTINGS 共享嵌套对象
                        this.plugin.settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
                        
                        // 清理运行期缓存
                        MarkdownOutlineManager.resetExpandState();
                        
                        // 移除悬浮按钮，随后按默认位置重新创建
                        FloatingButtonManager.removeFloatingButton();
                        
                        await this.plugin.saveSettings();
                        
                        // 按默认设置重新显示悬浮按钮
                        FloatingButtonManager.updateFloatingButtonVisibility();
                        
                        this.display();
                        new Notice('设置与大纲数据已重置', 3000);
                    });
                    
                    modal.open();
                })
            );
        
        // 在重置设置下方添加分隔线
        containerEl.createEl('hr', {cls: 'setting-divider'});
        
        
        // 添加使用说明
        containerEl.createEl('h2', {text: '使用说明'});
        containerEl.createEl('h3', {text: '1.活动标签页为 Excalidraw 画布时：'});
        const excalidrawUsageList = containerEl.createEl('ul');
        excalidrawUsageList.createEl('li', {text: '点击悬浮按钮的上半部分或通过快捷键可打开大纲面板；'});
        excalidrawUsageList.createEl('li', {text: '点击悬浮按钮的下半部分或通过快捷键可添加新的大纲条目；'});
        excalidrawUsageList.createEl('li', {text: '在大纲面板中，右键单击大纲条目可进行编辑、删除等操作；'});
        excalidrawUsageList.createEl('li', {text: '支持批量添加大纲条目。'});

        containerEl.createEl('h3', {text: '2.活动标签页为 Markdown 文档时：'});
        const markdownUsageList = containerEl.createEl('ul');
        markdownUsageList.createEl('li', {text: '插件自动读取文档标题生成大纲；'});
        markdownUsageList.createEl('li', {text: '大纲面板支持点击定位、修改标题内容/层级；'});
        markdownUsageList.createEl('li', {text: '大纲面板支持调整排序（标题块及其正文整体移动）。'});

        containerEl.createEl('h3', {text: '3.悬浮按钮：'});
        const floatingButtonUsageList = containerEl.createEl('ul');
        floatingButtonUsageList.createEl('li', {text: '支持拖拽调整位置；'});
        floatingButtonUsageList.createEl('li', {text: '支持快捷键隐藏与显示。'});
    }
}