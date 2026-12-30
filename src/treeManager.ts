// Tree Manager Module for Excalidraw Outline
// 树状管理系统模块
// 功能: 计算和管理大纲条目的父子关系，提供展开/折叠功能
// 作者：tuya-tuya

import { Notice } from "obsidian";

export class TreeManager {
    /**
     * 计算条目的父子关系
     * @param {Array} elements - 按从上到下顺序排列的条目数组
     * @returns {Object} 包含父子关系信息的对象
     */
    static calculateParentChildRelations(elements: Array<any>): { elements: Array<any>, warnings: Array<string> } {
        try {
            if (!elements || elements.length === 0) {
                return { elements: [], warnings: [] };
            }
            
            if (elements.length === 1) {
                const singleElement = { ...elements[0] };
                singleElement.parentId = null;
                singleElement.childrenIds = [];
                singleElement.isExpanded = true;
                singleElement.weExpanded = true;
                return { elements: [singleElement], warnings: [] };
            }
            
            // 创建元素ID数组，按从上到下顺序
            const elementIds = elements.map(el => el.id);
            
            // 初始化结果数组
            const resultElements = elements.map(el => ({
                ...el,
                parentId: null,
                childrenIds: [],
                isExpanded: el.isExpanded !== undefined ? el.isExpanded : true,
                weExpanded: el.weExpanded !== undefined ? el.weExpanded : true
            }));
            
            const warnings: Array<string> = [];
            
            // 从最后一个元素开始，按逆序向上计算寻找父级
            for (let i = elementIds.length - 1; i >= 0; i--) {
                const currentElement = resultElements[i];
                const currentLevel = currentElement.level;
                
                // 如果level为1，表示根级，无需寻找父级
                if (currentLevel === 1) {
                    continue;
                }
                
                // 向上寻找父级
                let parentFound = false;
                for (let j = i - 1; j >= 0; j--) {
                    const candidateElement = resultElements[j];
                    const candidateLevel = candidateElement.level;
                    const levelDiff = currentLevel - candidateLevel;
                    
                    if (levelDiff === 1) {
                        // 找到直接父级
                        currentElement.parentId = candidateElement.id;
                        if (!candidateElement.childrenIds) {
                            candidateElement.childrenIds = [];
                        }
                        candidateElement.childrenIds.push(currentElement.id);
                        parentFound = true;
                        break;
                    } else if (levelDiff === 0) {
                        // 同级，继续向上寻找
                        continue;
                    } else if (levelDiff > 1) {
                        // level差值大于1，说明层级跳跃
                        warnings.push(`条目"${currentElement.text}"的层级设置可能不正确，建议通过下拉选择框重新设置level`);
                        console.warn(`[TreeManager] 层级跳跃警告: ${currentElement.text}, level差值: ${levelDiff}`);
                        break;
                    } else if (levelDiff < 0) {
                        // level差值小于0，继续向上寻找
                        continue;
                    }
                }
                
                if (!parentFound && currentLevel > 1) {
                    console.warn(`[TreeManager] 未找到条目"${currentElement.text}"的父级`);
                    warnings.push(`条目"${currentElement.text}"未找到合适的父级，请检查层级设置`);
                }
            }

            /*
            console.log('[TreeManager] 结果:', resultElements.map(el => ({
                text: el.text,
                level: el.level,
                parentId: el.parentId,
                childrenIds: el.childrenIds
            })));
            */
            
            return { elements: resultElements, warnings };
            
        } catch (error) {
            console.error('[TreeManager] 计算父子关系时出错:', error);
            throw new Error(`计算父子关系失败: ${error.message}`);
        }
    }
    
    /**
     * 更新条目的展开状态
     * @param {Array} elements - 条目数组
     * @param {string} elementId - 要更新状态的条目ID
     * @param {boolean} isExpanded - 新的展开状态
     * @returns {Array} 更新后的条目数组
     */
    static updateElementExpandedState(elements: Array<any>, elementId: string, isExpanded: boolean): Array<any> {
        try {
            const updatedElements = elements.map(el => {
                if (el.id === elementId) {
                    return { ...el, isExpanded };
                }
                return el;
            });
            
            // 更新全局展开状态
            const hasExpandedItems = updatedElements.some(el => el.childrenIds && el.childrenIds.length > 0 && el.isExpanded);
            const updatedWithGlobalState = updatedElements.map(el => ({
                ...el,
                weExpanded: hasExpandedItems
            }));
            return updatedWithGlobalState;
            
        } catch (error) {
            console.error('[TreeManager] 更新展开状态时出错:', error);
            throw new Error(`更新展开状态失败: ${error.message}`);
        }
    }
    
    /**
     * 全局展开/折叠所有条目
     * @param {Array} elements - 条目数组
     * @param {boolean} expandAll - true为展开所有，false为折叠所有
     * @returns {Array} 更新后的条目数组
     */
    static toggleAllElements(elements: Array<any>, expandAll: boolean): Array<any> {
        try {
            const updatedElements = elements.map(el => ({
                ...el,
                isExpanded: expandAll,
                weExpanded: expandAll
            }));
            return updatedElements;
            
        } catch (error) {
            console.error('[TreeManager] 全局展开/折叠时出错:', error);
            throw new Error(`全局展开/折叠失败: ${error.message}`);
        }
    }
    
    /**
     * 获取条目的所有子级（包括孙级等）
     * @param {Array} elements - 条目数组
     * @param {string} parentId - 父级条目ID
     * @returns {Array} 所有子级条目ID数组
     */
    static getAllChildrenIds(elements: Array<any>, parentId: string): Array<string> {
        try {
            const parentElement = elements.find(el => el.id === parentId);
            if (!parentElement || !parentElement.childrenIds) {
                return [];
            }
            
            let allChildren: Array<string> = [...parentElement.childrenIds];
            
            // 递归获取所有子级的子级
            parentElement.childrenIds.forEach((childId: string) => {
                const childChildren = TreeManager.getAllChildrenIds(elements, childId);
                allChildren = allChildren.concat(childChildren);
            });
            
            return allChildren;
            
        } catch (error) {
            console.error('[TreeManager] 获取所有子级时出错:', error);
            new Notice(`获取所有子级失败: ${error.message}`);
            return [];
        }
    }
    
    /**
     * 检查条目是否应该显示（基于父级的展开状态）
     * @param {Array} elements - 条目数组
     * @param {string} elementId - 要检查的条目ID
     * @returns {boolean} 是否应该显示
     */
    static shouldElementBeVisible(elements: Array<any>, elementId: string): boolean {
        try {
            const element = elements.find(el => el.id === elementId);
            if (!element) return false;
            
            // 根级条目总是显示
            if (element.level === 1) return true;
            
            // 检查所有父级是否都展开
            let currentElement = element;
            while (currentElement.parentId) {
                const parent = elements.find(el => el.id === currentElement.parentId);
                if (!parent || !parent.isExpanded) {
                    return false;
                }
                currentElement = parent;
            }
            
            return true;
            
        } catch (error) {
            console.error('[TreeManager] 检查条目可见性时出错:', error);
            return true; // 出错时默认显示
        }
    }
    
    /**
     * 过滤可见的条目
     * @param {Array} elements - 条目数组
     * @returns {Array} 可见的条目数组
     */
    static getVisibleElements(elements: Array<any>): Array<any> {
        try {
            const visibleElements = elements.filter(el => 
                TreeManager.shouldElementBeVisible(elements, el.id)
            );
            
            //console.log(`[TreeManager] 可见条目数量: ${visibleElements.length}/${elements.length}`);
            return visibleElements;
            
        } catch (error) {
            console.error('[TreeManager] 过滤可见条目时出错:', error);
            return elements; // 出错时返回所有条目
        }
    }
    
    /**
     * 验证父子关系的完整性
     * @param {Array} elements - 条目数组
     * @returns {Object} 验证结果
     */
    static validateParentChildRelations(elements: Array<any>): { isValid: boolean, issues: Array<string> } {
        try {
            const issues: Array<string> = [];
            
            elements.forEach(element => {
                // 检查parentId是否指向存在的元素
                if (element.parentId) {
                    const parent = elements.find(el => el.id === element.parentId);
                    if (!parent) {
                        issues.push(`条目"${element.text}"的父级ID"${element.parentId}"不存在`);
                    }
                }
                
                // 检查childrenIds是否都指向存在的元素
                if (element.childrenIds && element.childrenIds.length > 0) {
                    element.childrenIds.forEach((childId: string) => {
                        const child = elements.find(el => el.id === childId);
                        if (!child) {
                            issues.push(`条目"${element.text}"的子级ID"${childId}"不存在`);
                        } else if (child.parentId !== element.id) {
                            issues.push(`条目"${element.text}"和"${child.text}"的父子关系不匹配`);
                        }
                    });
                }
            });
            
            console.log(`[TreeManager] 验证完成，发现 ${issues.length} 个问题`);
            new Notice(`验证完成，发现 ${issues.length} 个问题`);
            return { isValid: issues.length === 0, issues };
            
        } catch (error) {
            console.error('[TreeManager] 验证父子关系时出错:', error);
            return { isValid: false, issues: [`验证过程出错: ${error.message}`] };
        }
    }
    
    /**
     * 获取条目的完整子树块（包括自身和所有后代）
     * @param {Array} elements - 条目数组
     * @param {string} rootId - 根级条目ID
     * @returns {Array} 子树块中的所有元素（按原始顺序）
     */
    static getSubtreeBlock(elements: Array<any>, rootId: string): Array<any> {
        try {            
            const rootElement = elements.find(el => el.id === rootId);
            if (!rootElement) {
                return [];
            }
            
            // 获取所有后代ID
            const allDescendantIds = new Set([rootId]);
            const descendants = TreeManager.getAllChildrenIds(elements, rootId);
            descendants.forEach(id => allDescendantIds.add(id));
            
            // 按原始顺序提取子树块元素
            const subtreeBlock = elements.filter(el => allDescendantIds.has(el.id));
            
            //console.log(`[TreeManager] 子树块包含 ${subtreeBlock.length} 个元素`);
            return subtreeBlock;
            
        } catch (error) {
            console.error('[TreeManager] 获取子树块时出错:', error);
            new Notice(`获取子树块时出错: ${error.message}`);
            return [];
        }
    }
    
    /**
     * 检查是否为有效的块级重排序
     * @param {Array} elements - 条目数组
     * @param {Array} newOrder - 新的顺序（可能只包含部分元素）
     * @returns {Object} 检查结果
     */
    static validateBlockReorder(elements: Array<any>, newOrder: Array<string>): { isValid: boolean, isPartialReorder: boolean, message: string, [key: string]: any } {
        try {            
            const isPartialReorder = newOrder.length < elements.length;
            
            if (!isPartialReorder) {
                // 完整重排序，直接返回有效
                return { isValid: true, isPartialReorder: false, message: '完整重排序' };
            }
            
            // 部分重排序，检查是否为根级元素的重排序
            const newOrderElements = newOrder.map(id => elements.find(el => el.id === id)).filter(Boolean);
            const areAllRootLevel = newOrderElements.every(el => el.level === 1);
            
            if (areAllRootLevel) {
                return { 
                    isValid: true, 
                    isPartialReorder: true, 
                    message: '根级元素块重排序',
                    rootLevelCount: newOrderElements.length
                };
            }
            
            // 检查是否为同一父级下的同级重排序
            const firstElement = newOrderElements[0];
            if (firstElement && firstElement.parentId) {
                const sameParent = newOrderElements.every(el => el.parentId === firstElement.parentId);
                if (sameParent) {
                    return { 
                        isValid: true, 
                        isPartialReorder: true, 
                        message: '同级元素重排序',
                        parentId: firstElement.parentId
                    };
                }
            }
            
            return { 
                isValid: false, 
                isPartialReorder: true, 
                message: '无效的部分重排序：包含不同层级或不同父级的元素' 
            };
            
        } catch (error) {
            console.error('[TreeManager] 验证块级重排序时出错:', error);
            return { isValid: false, isPartialReorder: false, message: `验证过程出错: ${error.message}` };
        }
    }
    
    /**
     * 智能重排序元素（根据情况选择最佳策略）
     * @param {Array} elements - 条目数组
     * @param {Array} newOrder - 新的顺序
     * @returns {Object} 重排序结果
     */
    static smartReorderElements(elements: Array<any>, newOrder: Array<string>): { elements: Array<any>, warnings: Array<string> } {
        try {
            // 验证重排序的有效性
            const validation = TreeManager.validateBlockReorder(elements, newOrder);
            
            if (!validation.isValid) {
                throw new Error(validation.message);
            }
            
            if (!validation.isPartialReorder) {
                // 完整重排序，直接按新顺序排列
                const elementMap = new Map();
                elements.forEach(el => elementMap.set(el.id, el));
                
                const reorderedElements: Array<any> = [];
                const processedIds = new Set();
                
                // 按新顺序添加元素
                for (const id of newOrder) {
                    if (elementMap.has(id)) {
                        reorderedElements.push(elementMap.get(id));
                        processedIds.add(id);
                    }
                }
                
                // 添加未处理的元素
                elements.forEach(el => {
                    if (!processedIds.has(el.id)) {
                        reorderedElements.push(el);
                    }
                });
                
                return { elements: reorderedElements, warnings: [] };
            }
            
            if (validation.message.includes('根级元素')) {
                // 根级元素块重排序
                return TreeManager.reorderRootLevelBlocks(elements, newOrder);
            } else if (validation.message.includes('同级元素')) {
                // 同级元素重排序
                return TreeManager.reorderSiblingElements(elements, newOrder, validation.parentId);
            }
            
            throw new Error('未知的部分重排序类型');
            
        } catch (error) {
            console.error('[TreeManager] 智能重排序失败:', error);
            throw error;
        }
    }
    
    /**
     * 重排序根级元素块
     * @param {Array} elements - 条目数组
     * @param {Array} newRootOrder - 新的根级元素顺序
     * @returns {Object} 重排序结果
     */
    static reorderRootLevelBlocks(elements: Array<any>, newRootOrder: Array<string>): { elements: Array<any>, warnings: Array<string> } {
        try {
            const result: Array<any> = [];
            const processedIds = new Set();
            
            // 为每个根级元素构建其完整的子树块
            for (const rootId of newRootOrder) {
                const subtreeBlock = TreeManager.getSubtreeBlock(elements, rootId);
                result.push(...subtreeBlock);
                subtreeBlock.forEach(el => processedIds.add(el.id));
            }
            
            // 添加未处理的元素
            const unprocessedElements = elements.filter(el => !processedIds.has(el.id));
            result.push(...unprocessedElements);
            return { elements: result, warnings: [] };
            
        } catch (error) {
            console.error('[TreeManager] 重排序根级元素块失败:', error);
            throw error;
        }
    }
    
    /**
     * 重排序同级元素
     * @param {Array} elements - 条目数组
     * @param {Array} newSiblingOrder - 新的同级元素顺序
     * @param {string} parentId - 父级元素ID
     * @returns {Object} 重排序结果
     */
    static reorderSiblingElements(elements: Array<any>, newSiblingOrder: Array<string>, parentId: string): { elements: Array<any>, warnings: Array<string> } {
        try {
            const result = [...elements];
            const siblingIds = new Set(newSiblingOrder);
            
            // 找到所有同级元素的位置
            const siblingIndices: Array<number> = [];
            result.forEach((el, index) => {
                if (siblingIds.has(el.id)) {
                    siblingIndices.push(index);
                }
            });
            
            // 按新顺序重新排列同级元素
            const siblingElements = newSiblingOrder.map(id => result.find(el => el.id === id)).filter(Boolean);
            
            // 替换原位置的元素
            siblingIndices.forEach((originalIndex, newIndex) => {
                if (siblingElements[newIndex]) {
                    result[originalIndex] = siblingElements[newIndex];
                }
            });
            return { elements: result, warnings: [] };
            
        } catch (error) {
            console.error('[TreeManager] 重排序同级元素失败:', error);
            throw error;
        }
    }

    /**
     * 初始化TreeManager
     */
    static init() {
        // 此处可添加初始化逻辑
    }

    /**
     * 清理TreeManager资源
     */
    static cleanup() {
        // 此处可添加清理逻辑
    }
}
