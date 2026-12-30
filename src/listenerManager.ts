import { App, Notice } from 'obsidian';
import { OutlinePanelManager } from './outlinePanel';
import { FloatingButtonManager } from './floatingButton';
import { ExcalidrawInteraction } from './excalidrawInteraction';
import type ExcalidrawOutlinePlugin from '../main';

export class ListenerManager {
    private static app: App;
    private static plugin: ExcalidrawOutlinePlugin;
    private static refreshTimer: number | null = null;
    
    static init(app: App, plugin: ExcalidrawOutlinePlugin) {
        ListenerManager.app = app;
        ListenerManager.plugin = plugin;
    }
    
    static cleanup() {
        // 监听器通过registerEvent注册，会自动清理，这里只需要清理防抖计时器
        if (ListenerManager.refreshTimer !== null) {
            window.clearTimeout(ListenerManager.refreshTimer);
            ListenerManager.refreshTimer = null;
        }
    }
    
    /**
     * 防抖刷新大纲面板，避免频繁重建 DOM
     */
    static scheduleOutlineRefresh(delay: number = 200) {
        if (ListenerManager.refreshTimer !== null) {
            window.clearTimeout(ListenerManager.refreshTimer);
        }
        ListenerManager.refreshTimer = window.setTimeout(() => {
            ListenerManager.refreshTimer = null;
            OutlinePanelManager.updateOutlinePanel();
        }, delay);
    }
    
    static listenToExcalidrawViews() {
        // 监听工作区布局变化
        ListenerManager.plugin.registerEvent(
            ListenerManager.app.workspace.on('layout-change', () => {
                ListenerManager.handleLayoutChange();
            })
        );
        
        // 监听活动视图变化
        ListenerManager.plugin.registerEvent(
            ListenerManager.app.workspace.on('active-leaf-change', () => {
                ListenerManager.handleActiveLeafChange();
            })
        );
        
        // 监听文件保存事件
        ListenerManager.plugin.registerEvent(
            ListenerManager.app.vault.on('modify', () => {
                ListenerManager.handleFileModify();
            })
        );

        // 监听元数据缓存变化（标题新增、修改、删除），保持 Markdown 大纲同步
        ListenerManager.plugin.registerEvent(
            (ListenerManager.app.metadataCache as any).on('changed', (file: any) => {
                const activeFile = ListenerManager.app.workspace.getActiveFile();
                if (activeFile && file && activeFile.path === file.path) {
                    ListenerManager.scheduleOutlineRefresh();
                }
            })
        );
    }
    
    static setupFileListeners() {
        // 文件重命名监听器
        const fileRenameListener = (file: any, oldPath: string) => {
            try {
                // 检查是否是Excalidraw文件
                const isExcalidraw = file.name.includes('.excalidraw');
                if (!isExcalidraw) {
                    return;
                }
                
                // 检查是否有旧路径的数据
                if (ListenerManager.plugin.settings.fileOutlines[oldPath]) {
                    // 迁移数据到新路径
                    ListenerManager.plugin.settings.fileOutlines[file.path] = ListenerManager.plugin.settings.fileOutlines[oldPath];
                    delete ListenerManager.plugin.settings.fileOutlines[oldPath];
                    ListenerManager.plugin.saveSettings();
                }
                
                // 更新大纲面板中的当前文件名显示
                OutlinePanelManager.updateOutlinePanelCurrentFile();
            } catch (error) {
                console.error('[Excalidraw大纲插件] 文件重命名失败:', error);
                new Notice(`文件重命名失败`, 3000)
            }
        };
        
        // 文件删除监听器
        const fileDeleteListener = (file: any) => {
            try {
                // 检查是否是Excalidraw文件
                const isExcalidraw = file.name.includes('.excalidraw');
                if (!isExcalidraw) {
                    return;
                }
                
                // 检查是否有该文件的大纲数据
                if (ListenerManager.plugin.settings.fileOutlines[file.path]) {
                    // 删除对应的大纲数据
                    delete ListenerManager.plugin.settings.fileOutlines[file.path];
                    ListenerManager.plugin.saveSettings();
                }
            } catch (error) {
                console.error('[Excalidraw大纲插件] 文件删除失败:', error);
                new Notice(`文件删除失败`)
            }
        };
        
        // 注册监听器
        ListenerManager.plugin.registerEvent(ListenerManager.app.vault.on('rename', fileRenameListener));
        ListenerManager.plugin.registerEvent(ListenerManager.app.vault.on('delete', fileDeleteListener));
    }
    
    static cleanupFileListeners() {
        // 监听器通过registerEvent注册，会自动清理，这里不需要手动清理
    }
    
    static handleLayoutChange() {
        FloatingButtonManager.updateFloatingButtonVisibility();
        ListenerManager.updateActiveExcalidrawView();
    }
    
    static handleActiveLeafChange() {
        FloatingButtonManager.updateFloatingButtonVisibility();
        ListenerManager.updateActiveExcalidrawView();
        // 更新大纲面板内容
        OutlinePanelManager.updateOutlinePanel();
        // 更新大纲面板中的当前文件名显示
        OutlinePanelManager.updateOutlinePanelCurrentFile();
    }
    
    static handleFileModify() {
        // 防抖更新大纲面板内容
        ListenerManager.scheduleOutlineRefresh();
    }
    
    static updateActiveExcalidrawView() {
        ListenerManager.plugin.activeExcalidrawView = ExcalidrawInteraction.getActiveExcalidrawView();
    }
}