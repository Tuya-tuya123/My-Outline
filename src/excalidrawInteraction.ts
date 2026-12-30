import { App, Notice } from 'obsidian';

/**
 * Excalidraw交互工具类
 * 提供与Excalidraw API交互的方法
 */
export class ExcalidrawInteraction {
    private static app: App;

    /**
     * 初始化ExcalidrawInteraction
     * @param app Obsidian App实例
     */
    static init(app: App): void {
        ExcalidrawInteraction.app = app;
    }

    /**
     * 清理资源
     */
    static cleanup(): void {
        // 此处可添加清理逻辑
    }

    // 获取当前活动的Excalidraw视图
    // 检查当前活动窗口的文件是否为Excalidraw文件
    static isActiveFileExcalidraw(): boolean {
        const activeFile = ExcalidrawInteraction.app.workspace.getActiveFile();
        if (!activeFile) {
            return false;
        }
        const isExcalidraw = activeFile.name.includes('.excalidraw');

        return isExcalidraw;
    }
    
    static getActiveExcalidrawView() {

        
        // 先检查当前活动文件是否为Excalidraw文件
        if (!ExcalidrawInteraction.isActiveFileExcalidraw()) {
            return null;
        }
        
        // 尝试多种方式获取Excalidraw视图
        const activeLeaf = ExcalidrawInteraction.app.workspace.activeLeaf;
        if (activeLeaf) {
            // 检查当前活动视图是否是Excalidraw视图
            if (activeLeaf.view && typeof activeLeaf.view === 'object') {
                // 通过检查是否有excalidrawAPI属性来判断是否是Excalidraw视图
                if ('excalidrawAPI' in activeLeaf.view) {

                    return activeLeaf.view;
                }
                // 检查视图类型
                if (activeLeaf.view.getViewType && activeLeaf.view.getViewType() === 'excalidraw') {

                    return activeLeaf.view;
                }
            }
        }
        
        // 尝试获取所有可能的Excalidraw视图
        const allLeaves = ExcalidrawInteraction.app.workspace.getLeavesOfType('excalidraw');
        for (const leaf of allLeaves) {
            if (leaf.view && typeof leaf.view === 'object' && 'excalidrawAPI' in leaf.view) {

                return leaf.view;
            }
        }
        return null;
    }

    // 获取当前Excalidraw文件的元素
    static getExcalidrawElements() {

        
        const activeView = ExcalidrawInteraction.getActiveExcalidrawView();
        if (!activeView) {
            return [];
        }
        
        // 尝试从Excalidraw视图获取元素
        try {
            const excalidrawAPI = (activeView as any).excalidrawAPI;
            if (excalidrawAPI) {
                const elements = excalidrawAPI.getSceneElements();

                return elements;
            }
        } catch (e) {
            console.error('[Excalidraw大纲插件] 获取Excalidraw元素失败:', e);
            new Notice(`获取Excalidraw元素失败`, 3000)
        }
        
        return [];
    }

    // 获取Excalidraw视图中被选中的元素
    static getExcalidrawSelectedElements() {
        // 直接获取最新的视图，不依赖缓存
        const activeView = ExcalidrawInteraction.getActiveExcalidrawView();
        if (!activeView) {
            return [];
        }
        
        try {
            const excalidrawAPI = (activeView as any).excalidrawAPI;
            if (excalidrawAPI) {
                let selectedElements = [];
                
                // 原脚本核心逻辑：获取选中元素
                if (typeof excalidrawAPI.getAppState === 'function') {
                    // 从AppState获取选中元素ID
                    const appState = excalidrawAPI.getAppState();

                    
                    if (appState && appState.selectedElementIds) {
                        const selectedElementIds = appState.selectedElementIds;
                        const selectedIds = Object.keys(selectedElementIds);

                        
                        // 获取所有场景元素
                        let allElements = [];
                        if (typeof excalidrawAPI.getSceneElements === 'function') {
                            allElements = excalidrawAPI.getSceneElements();
                        } else if (typeof excalidrawAPI.getViewElements === 'function') {
                            allElements = excalidrawAPI.getViewElements();
                        }
                        
                        if (allElements && Array.isArray(allElements)) {
                            // 过滤出选中的元素
                            selectedElements = allElements.filter((el: any) => 
                                selectedIds.includes(el.id)
                            );

                        }
                    }
                } 
                
                // 如果上述方法失败，尝试使用getSelectedElements方法
                if (selectedElements.length === 0 && typeof excalidrawAPI.getSelectedElements === 'function') {
                    const result = excalidrawAPI.getSelectedElements();

                    
                    // 处理不同返回格式
                    if (Array.isArray(result)) {
                        selectedElements = result;
                    } else if (result && Array.isArray(result.elements)) {
                        selectedElements = result.elements;
                    } else if (result && typeof result === 'object') {
                        selectedElements = [result];
                    }
                }
                
                // 如果还是没有获取到，尝试检查activeView的selectedElements属性
                if (selectedElements.length === 0 && (activeView as any).selectedElements) {
                    selectedElements = (activeView as any).selectedElements;

                }
                
                // 确保返回的元素都有真实ID
                selectedElements = selectedElements.filter((el: any) => el && el.id);

                
                return selectedElements;
            }
        } catch (e) {
            console.error('[Excalidraw大纲插件] 获取选中元素失败:', e);
            new Notice(`获取选中元素失败`, 3000)
        }
        
        return [];
    }

    // 异步获取选中元素，添加重试机制以处理移动设备上的延迟
    static async getExcalidrawSelectedElementsAsync() {
        let attempts = 0;
        const maxAttempts = 3;
        const delayMs = 50;
        
        while (attempts < maxAttempts) {
            const elements = ExcalidrawInteraction.getExcalidrawSelectedElements();
            if (elements.length > 0) {
                return elements;
            }
            
            attempts++;
            if (attempts < maxAttempts) {
                // 等待一小段时间后重试
                await new Promise(resolve => setTimeout(resolve, delayMs));
            }
        }
        
        return [];
    }
}
