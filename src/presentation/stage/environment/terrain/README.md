# Three.js 正式矿区地表

`Terrain`只把几何和材质组件挂到传入场景，不创建相机、光照、渲染器或规则。主工程(X,Y,Z)=(模拟x,高度,模拟y)，可行走核心保持Y0；地图外的层叠玄武岩/矿水构成立体边界，地图内高岩组只布在现有`rocks`阻挡圆内。`heightAt`仅供表现采样，不能回写模拟或拾取规则。

接口：`new Terrain(scene,{width,height,rocks})`，等待`ready`加载入库纹理；`root`由场景切换控制，`update(timeSeconds,settings,visiblePoses)`、`reset()`、`dispose()`。settings使用weather/intensity，其他配置不影响规则。`snowTexture`和`snowSize`可供菌毯覆盖雪层；`snowHeightAt`/`surfaceHeightAt`提供CPU采样。

来源是项目原Weather-02的`basin.js`（分形噪声、台地/岩壁、分层碎岩和低位矿水）、`tracks.js`（按距离落脚/车辙、种类差异与降雪质量）、`powder.js/vert/frag`（压沟、两侧雪堆、压实与差分法线）。算法已迁入当前目录并适配2560×1664正式坐标，无运行时实验页依赖。PBR材质使用统一Three.js主光/阴影；旧土面图集的可行走土壤局部入库于`assets/environment/terrain/01/`，来源和离线重建工具随资产保存。

`Snowpack` 按场景时间记录当前积雪，`SnowField` 只读实体快照并按移动距离采样足印和车辙。两者共用 `snowpack.ts` 的落雪量积分。停雪后地面逐渐消融，压痕不再接收新雪回填。只在真实接触处压雪，选中圈另取局部净空。几何变形同时用于常规材质与深度材质。

边界：此模块不新增通行高差、雪地减速或碰撞规则；主工程正式地图与旧演练地形拓扑不同，不能将移植称为原演练地图完整实战复刻。
