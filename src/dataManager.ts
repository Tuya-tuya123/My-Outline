import { App, Notice } from 'obsidian';
import { ExcalidrawInteraction } from './excalidrawInteraction';
import { MarkdownOutlineManager } from './markdownOutlineManager';
import type ExcalidrawOutlinePlugin from '../main';

export class DataManager {
    private static app: App;
    private static plugin: ExcalidrawOutlinePlugin;
    
    static init(app: App, plugin: ExcalidrawOutlinePlugin) {
        DataManager.app = app;
        DataManager.plugin = plugin;
    }
    
    static cleanup() {
        // 数据管理模块无需特殊清理
    }
    
    static async exportOutlineData() {
        try {
            // 获取Vault实例
            const vault = DataManager.app.vault;
            
            // 定义导出路径
            const exportFolderPath = 'Excalidraw/Outline-Data';
            
            // 使用参考文件的文件名格式：Outlin-Data-YYYY.MM.DD.HH.mm.ss.ms.json
            const now = new Date();
            const year = now.getFullYear();
            const month = String(now.getMonth() + 1).padStart(2, '0');
            const day = String(now.getDate()).padStart(2, '0');
            const hours = String(now.getHours()).padStart(2, '0');
            const minutes = String(now.getMinutes()).padStart(2, '0');
            const seconds = String(now.getSeconds()).padStart(2, '0');
            const milliseconds = String(now.getMilliseconds()).padStart(3, '0');
            
            const exportFileName = `Outlin-Data-${year}.${month}.${day}.${hours}.${minutes}.${seconds}.${milliseconds}.json`;
            const exportFilePath = `${exportFolderPath}/${exportFileName}`;
            
            // 检查文件夹是否存在，不存在则创建
            const folderExists = await vault.adapter.exists(exportFolderPath);
            if (!folderExists) {
                await vault.createFolder(exportFolderPath);
            }
            
            // 准备导出数据 - 直接使用fileOutlines对象，与参考文件格式一致
            const exportData = DataManager.plugin.settings.fileOutlines;
            
            // 转换为JSON字符串
            const jsonData = JSON.stringify(exportData, null, 2);
            
            // 写入文件
            await vault.adapter.write(exportFilePath, jsonData);
            
            new Notice(`大纲数据已导出到 ${exportFilePath}`);

        } catch (error) {
            new Notice('导出大纲数据失败: ' + (error as Error).message, 3000);
        }
    }
    
    static async importOutlineData() {
        try {
            // 创建文件选择器
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.json';
            
            // 使用Promise包装文件选择事件
            const fileSelected = new Promise<File | null>((resolve) => {
                input.addEventListener('change', (e) => {
                    const files = (e.target as HTMLInputElement).files;
                    resolve(files && files.length > 0 ? files[0] : null);
                });
                
                // 触发文件选择对话框
                input.click();
            });
            
            const selectedFile = await fileSelected;
            if (!selectedFile) {
                new Notice('未选择文件，取消导入');
                return;
            }
            
            // 读取文件内容
            const content = await selectedFile.text();
            const importData = JSON.parse(content);
            
            // 验证导入数据格式
            if (typeof importData !== 'object' || importData === null) {
                throw new Error('导入文件格式不正确');
            }
            
            // 处理不同的数据格式
            let actualData: any;
            if (importData.fileOutlines) {
                // 原脚本格式：包含fileOutlines包装层
                actualData = importData.fileOutlines;
            } else {
                // 插件格式：直接是fileOutlines对象
                actualData = importData;
            }
            
            // 合并导入的数据
            DataManager.plugin.settings.fileOutlines = { ...DataManager.plugin.settings.fileOutlines, ...actualData };
            await DataManager.plugin.saveSettings();
            
            new Notice('大纲数据导入成功');

        } catch (error) {
            new Notice('导入大纲数据失败: ' + (error as Error).message);
        }
    }
    
    static getCurrentOutlineData(): { elements: any[] } {
        // Markdown 文档：大纲直接来自 Obsidian 原生标题
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            return MarkdownOutlineManager.getOutlineData();
        }

        const activeFile = DataManager.app.workspace.getActiveFile();
        if (!activeFile) {
            return { elements: [] };
        }
        
        // 检查是否为Excalidraw文件
        if (!ExcalidrawInteraction.isActiveFileExcalidraw()) {
            return { elements: [] };
        }
        
        const filePath = activeFile.path;
        
        // 确保fileOutlines对象存在
        if (!DataManager.plugin.settings.fileOutlines) {
            DataManager.plugin.settings.fileOutlines = {};
        }
        
        // 确保当前文件的数据结构存在
        if (!DataManager.plugin.settings.fileOutlines[filePath]) {
            DataManager.plugin.settings.fileOutlines[filePath] = { elements: [] };
        }
        
        return DataManager.plugin.settings.fileOutlines[filePath];
    }
    
    static saveCurrentOutlineData(data: any) {
        // Markdown 文档以文档内容为唯一数据源，无需保存到插件设置
        if (MarkdownOutlineManager.isActiveMarkdownFile()) {
            return;
        }

        const activeFile = DataManager.app.workspace.getActiveFile();
        if (!activeFile) {
            new Notice('未找到活动文件，无法保存大纲数据');
            return;
        }
        
        // 检查是否为Excalidraw文件
        if (!ExcalidrawInteraction.isActiveFileExcalidraw()) {
            return;
        }
        
        const filePath = activeFile.path;
        
        // 确保fileOutlines对象存在
        if (!DataManager.plugin.settings.fileOutlines) {
            DataManager.plugin.settings.fileOutlines = {};
        }
        
        // 保存数据
        DataManager.plugin.settings.fileOutlines[filePath] = data;
        DataManager.plugin.saveSettings();
    }
    
    static async migrateData() {
        try {
            // 检查是否已迁移
            if (DataManager.plugin.dataMigrated) {
                return;
            }
            
            // 从原脚本的localStorage位置获取数据
            const oldData = localStorage.getItem('excalidraw-outline-data');
            if (oldData) {
                try {
                    const parsedData = JSON.parse(oldData);
                    
                    // 将旧数据迁移到插件设置中
                    if (parsedData.fileOutlines) {
                        DataManager.plugin.settings.fileOutlines = parsedData.fileOutlines;
                        await DataManager.plugin.saveSettings();
                        new Notice('Excalidraw大纲数据已成功迁移到插件设置');
                    }
                    
                    // 标记为已迁移
                    DataManager.plugin.dataMigrated = true;
                    
                    // 可选：清除旧数据
                    localStorage.removeItem('excalidraw-outline-data');
                } catch (e) {
                    console.error('[Excalidraw大纲插件] 数据迁移失败:', e);
                    new Notice('数据迁移失败，请手动检查');
                }
            }
        } catch (e) {
            console.error('[Excalidraw大纲插件] 数据迁移过程出错:', e);
            new Notice('数据迁移过程出错', 3000);
        }
    }
}