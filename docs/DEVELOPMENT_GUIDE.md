# CircuitFlow 代码架构与开发指引

> 基于当前仓库代码整理，适用于后续本地功能开发、SPICE 能力扩展和 GitHub Pages 发布维护。

## 1. 文档目标

CircuitFlow 是一个纯浏览器端的电路原理图编辑与仿真应用。当前主链路已经打通：

1. 从元件库拖放或点击添加元件。
2. 在 SVG 画布中移动、旋转、选择元件。
3. 手工正交连线或使用 A* 自动布线。
4. 将画布中的元件与连接关系转换为 SPICE 网表。
5. 在 Web Worker 中运行 NGSPICE WebAssembly。
6. 解析 NGSPICE 文本输出，并通过曲线、表格和探针查看结果。

仓库还包含 Datasheet AI 导入、自动电气检查、AI Agent、报告、浏览器本地保存和可选 Supabase 集成。需要特别注意：**Datasheet 导入目前主要完成“图形元件定义”，尚未形成完整的通用 SPICE 模型导入能力。**

本文将当前实现分为三类：

- **可用**：端到端链路已经存在，适合作为后续开发基础。
- **部分可用**：主要功能已存在，但存在明显约束或未覆盖场景。
- **占位/规划中**：代码入口存在，但还不是完整产品能力。

## 2. 技术栈与运行形态

| 层次 | 当前实现 |
| --- | --- |
| UI | React 19、TypeScript、Tailwind CDN、Lucide Icons |
| 构建 | Vite 6 |
| 状态 | React Context + 自定义 Hooks |
| 原理图画布 | SVG 分层渲染 |
| 波形图 | D3 |
| 仿真 | NGSPICE JavaScript/WASM + Web Worker |
| AI | Google Gemini SDK，浏览器直接调用 |
| 持久化 | localStorage、JSON 导入导出，可选 Supabase |
| 部署 | GitHub Pages，生产路径 `/circuitflow/` |

应用没有业务后端，编辑、网表生成和仿真都发生在浏览器中。GitHub Pages 只负责分发静态资源。开发环境由 `vite.config.ts` 使用 `/` 作为 base，生产构建使用 `/circuitflow/`，因此当前 Pages 配置不会改变本地开发访问方式。

## 3. 总体架构

```mermaid
flowchart TB
    Entry[index.tsx / App.tsx]
    CP[CircuitProvider]
    AP[AgentProvider]
    UI[Sidebar / Toolbar / Canvas / Property / Overlay]
    State[useCircuitState]
    Actions[useCircuitActions]
    Persistence[useCircuitPersistence]
    SimState[useCircuitSimulation]
    Checker[useCircuitAutoCheck]
    Netlist[netlistGenerator]
    Worker[simulationService Web Worker]
    NG[NGSPICE WASM]
    Parser[spiceParser]
    Graph[Graph System / D3]

    Entry --> CP --> AP --> UI
    CP --> State
    CP --> Actions
    CP --> Persistence
    CP --> SimState
    CP --> Checker
    UI --> Actions
    UI --> Netlist
    Netlist --> Worker --> NG
    NG --> Parser --> SimState --> Graph
```

架构上可以理解为四层：

1. **界面与交互层**：`components/`、部分 `hooks/`。
2. **应用状态与编排层**：`context/`、`simulation/control.ts`。
3. **领域服务层**：`services/`、`simulation/models/`。
4. **运行资源层**：`public/spice/ngspice.js` 和 `public/spice/ngspice.wasm`。

## 4. 目录和模块职责

### 4.1 应用入口

| 文件 | 职责 |
| --- | --- |
| `index.tsx` | 创建 React 根节点并挂载应用。 |
| `App.tsx` | 组合 Provider、侧栏、工具栏、画布、属性面板、AI 面板和调试面板。 |
| `vite.config.ts` | Vite、React 插件、本地服务器、GitHub Pages base 和构建期环境变量。 |
| `types.ts` | 跨模块共享的主要业务类型。 |
| `constants.ts` | 网格常量、缩放范围和内置元件库。 |

### 4.2 状态与应用动作

`context/CircuitContext.tsx` 是编辑器的总装配点，它没有单独实现大量业务，而是组合以下 Hooks：

| Hook | 主要职责 |
| --- | --- |
| `useCircuitState` | 元件、导线、虚拟网格、报告、选择、工具、视口、主题、自定义元件和撤销历史。 |
| `useCircuitActions` | 元件/导线增删改、位号生成、元件注册、旋转、自动重布线和报告操作。 |
| `useCircuitSimulation` | 仿真配置、结果、最近一次节点映射、探针状态和图表窗格。 |
| `useCircuitPersistence` | localStorage 保存/加载和 JSON 文件导入/导出。 |
| `useCircuitAutoCheck` | 编辑后的延迟检查和仿真后的模型安全检查。 |

`CircuitContextType` 和动作依赖类型集中在 `context/circuit/circuitTypes.ts`。新增全局状态或动作时，应先判断它属于哪一个 Hook，再由 `CircuitProvider` 组合导出，避免继续扩大单一 Context 文件。

### 4.3 原理图编辑器

| 目录/文件 | 主要职责 |
| --- | --- |
| `components/sidebar/` | 元件库、搜索、拖放源和 Datasheet 导入入口。 |
| `components/canvas/Canvas.tsx` | SVG 画布容器和图层编排。 |
| `components/canvas/layers/` | 网格、导线、元件、选区、探针和包围盒等独立 SVG 图层。 |
| `components/canvas/symbols/` | 各类元件符号。 |
| `components/canvas/hooks/` | 坐标换算、命中测试、拖放和鼠标状态机。 |
| `hooks/useMove.ts` | 元件拖动。 |
| `hooks/useWiring.ts` | 手工正交连线状态。 |
| `hooks/useWireDrag.ts` | 已有导线线段拖动。 |
| `hooks/usePan.ts` | 视口平移。 |
| `services/circuitUtils.ts` | 旋转后的引脚坐标、引脚方向等几何工具。 |
| `services/powerNets.ts` | VCC/VEE/VDD/VSS 全局电源网络收集和电压冲突检查。 |

SVG 画布采用固定图层顺序：背景网格 -> 虚拟网格 -> 导线 -> 元件 -> 调试包围盒 -> 交互覆盖层。修改层级时要同时检查鼠标事件和 `pointer-events`，否则视觉上可见的对象可能无法命中，或透明命中区可能遮挡其他对象。

### 4.4 自动布线

| 文件 | 主要职责 |
| --- | --- |
| `services/routing/` | 稳定的 `SchematicRouter` 接口、项目数据转换、交叉关系和诊断输出。 |
| `services/auto-wiring/index.ts` | 默认 A* 适配器使用的内部障碍构建和算法入口。 |
| `services/auto-wiring/astar.ts` | A*、双向 A* 和最小堆。 |
| `services/auto-wiring/maps.ts` | 障碍物和已有导线占用图。 |
| `services/auto-wiring/cost.ts` | 转弯、交叉、靠近障碍等代价。 |
| `services/auto-wiring/simplifier.ts` | 路径简化。 |
| `services/auto-wiring/registry.ts` | 历史算法版本注册表。 |
| `services/auto-wiring/versions/` | 各版本策略实现。 |

应用层当前通过 `schematicRouter.route()` 使用默认 `1.6.1` A* 策略。注册表保留了大量历史版本，适合算法对比，但正式功能明确使用受测试保护的默认版本。元件移动时，与移动元件相关的导线会实时重路由；工具栏中的 `Magic Route` 会调用 `redesignCircuit()` 对现有导线顺序重新布线。

### 4.5 SPICE 与仿真

| 文件 | 主要职责 |
| --- | --- |
| `simulation/control.ts` | 从仿真配置构造指令，统一组织网表生成和仿真执行。 |
| `services/netlistGenerator.ts` | 电气网络合并、节点编号、器件行、模型和 `.PRINT` 生成。 |
| `services/spiceModels.ts` | 内置 `.MODEL` 和 `.SUBCKT` 文本。 |
| `services/simulationService.ts` | 加载 NGSPICE 资源、创建 Worker、执行仿真。 |
| `services/spiceParser.ts` | 将 NGSPICE stdout 表格和 `.meas` 输出解析为 `SimulationData`。 |
| `simulation/models/` | 各器件所需探针及派生电气量。 |
| `hooks/useSimulationRunner.ts` | UI 层运行状态、错误提示和结果回写。 |
| `components/modals/SimulationConfigModal.tsx` | TRAN、AC、DC 和 OP 配置。 |

### 4.6 结果与分析

| 文件/目录 | 主要职责 |
| --- | --- |
| `components/overlay/SimulationOverlay.tsx` | 可调整宽度的结果面板。 |
| `components/overlay/graph-pane/` | 单个图表窗格的数据准备和内容。 |
| `context/useGraphSystem.ts` | 图表窗格拆分、删除、变量和横轴管理。 |
| `components/debug/graph/` | D3 曲线渲染和交互。 |
| `services/VariableManager/` | 变量标准化与差分电压等派生量。 |
| `simulation/analyzers/ComponentReporter.ts` | 元件级分析信息。 |
| `services/modelValidation.ts` | 根据仿真结果检查器件压力。 |

### 4.7 AI、Datasheet 与云端能力

| 文件/目录 | 主要职责 |
| --- | --- |
| `app/actions/ai.ts` | 上传文件转 Base64，调用 Gemini 提取元件定义。 |
| `services/apiKeyManager.ts` | 浏览器端 API Key 读取和轮换。 |
| `context/AgentContext.tsx` | AI Agent 总入口。 |
| `context/agent/` | Agent 循环、状态、提示词、工具分派和处理器。 |
| `tools/` | 暴露给 Gemini 的工具声明。 |
| `services/agent/geminiService.ts` | Gemini 模型调用、限流重试和模型回退。 |
| `services/supabaseService.ts` | 共享元件读取/写入，云电路保存占位。 |

## 5. 核心领域模型

主要类型定义在 `types.ts`。

### 5.1 元件定义与元件实例

`ComponentDefinition` 描述“元件类别”：

- `type`：稳定的内部类型标识。
- `label`：界面显示名称。
- `symbol`：SVG 符号类型。
- `ports`：相对元件中心的引脚坐标。
- `defaultProperties`：默认阻值、型号、额定值等。
- `datasheet`：可选安全限值。

`CircuitComponent` 描述“放在画布上的一个实例”：

- `id`：运行时 UUID，用于状态引用。
- `designator`：用户可见编号，例如 `R1`、`Q2`。
- `definitionType`：关联 `ComponentDefinition.type`。
- `x/y/rotation`：画布位置与旋转。
- `properties`：这个实例实际使用的参数。

后续设计时应继续保持“定义”和“实例”分离。库中模型升级不应无条件覆盖用户已经修改的实例参数。

### 5.2 导线

`Wire` 保存两个端点和可选中间点：

- 端点通过 `componentId + portId` 绑定到元件引脚。
- `points` 只表示视觉路径中的中间折点。
- 电气连通性只依赖端点，不依赖折点坐标。

这个设计使移动元件时电气连接不会丢失，但也意味着视觉路径是否合理是另一个独立问题。

### 5.3 电路文件

`CircuitState` 当前包含：

- `components`
- `wires`
- `customDefinitions`
- `grids`
- `reports`
- `name`
- `lastModified`

新工程格式已有 `schemaVersion` 和基础运行时结构校验，并兼容旧版 CircuitState JSON。后续扩展 SPICE 模型字段时仍需增加显式迁移链和更完整的字段校验。

### 5.4 仿真数据

`SimulationConfig` 当前支持：

- `TRAN`：瞬态分析。
- `AC`：频率扫描，首版以 `VDB(...)` 输出幅频数据。
- `DC`：直流扫描。
- `OP`：工作点。

`SimulationData` 是列式表格的轻量表达：`variables` 是列名，`data` 的每一项是一行数值，同时可以保存 `.meas` 标量和原始日志。

`NetlistResult` 保存网表之外的关键映射：

- 画布端口 -> SPICE 节点。
- 画布元件 -> SPICE 元件名。
- 可选的电流检测源映射。

探针和后处理必须依赖这些映射，不应根据画布标签猜测 SPICE 名称。

## 6. 端到端功能调用链

### 6.1 从元件库拖放到画布

```mermaid
sequenceDiagram
    participant Item as ComponentListItem
    participant Canvas as Canvas/useDragDrop
    participant Context as useCircuitActions
    participant State as Circuit State
    participant Layer as ComponentLayer

    Item->>Item: dragstart 写入 circuit/component-type
    Item->>Canvas: drop(clientX, clientY)
    Canvas->>Canvas: screenToWorld + GRID_SIZE 对齐
    Canvas->>Context: addComponent(type, x, y)
    Context->>Context: 查定义并生成 UUID/designator
    Context->>State: 追加 CircuitComponent
    State->>Layer: React 重新渲染
    Layer->>Layer: CircuitComponentNode + SymbolShape
```

关键文件：

- 拖放源：`components/sidebar/ComponentListItem.tsx`
- 接收与坐标对齐：`components/canvas/hooks/events/useDragDrop.ts`
- 元件创建：`context/circuit/hooks/useCircuitActions.ts`
- 唯一编号：`services/unique-naming/`
- SVG 渲染：`components/canvas/layers/ComponentLayer.tsx`

补充入口：

- 点击侧栏元件会直接添加到 `(150, 150)`。
- Quick Add 使用 `pendingComponent` 进入幽灵元件放置状态，下一次画布点击才创建实例。

### 6.2 Datasheet 导入

```mermaid
flowchart LR
    Upload[PDF / PNG / JPG]
    Read[FileReader 转 Base64]
    Gemini[Gemini 2.5 Flash 结构化提取]
    Layout[生成左右分布的可视引脚坐标]
    Def[ComponentDefinition]
    Register[registerComponent]
    Library[customDefinitions]
    Cloud[可选 Supabase 分享]

    Upload --> Read --> Gemini --> Layout --> Def --> Register --> Library
    Register -.异步.-> Cloud
```

当前能生成的内容包括名称、类型、描述、符号、引脚和默认属性。随后元件会进入 `customDefinitions`，能在库中显示、拖放、保存和连线。

当前限制非常重要：

1. `ComponentDefinition` 没有通用的 SPICE 模型正文、子电路名称、引脚顺序和实例模板字段。
2. 未知自定义元件在网表中被输出为 `X... <nodes> <label>`。
3. 网表不会自动附加与该标签对应的 `.SUBCKT`。
4. 因而导入元件通常只能完成原理图表达，不能保证 NGSPICE 可执行。
5. 原始 PDF/图片没有随元件定义持久化。
6. AI 响应 schema 没有包含 `datasheet` 安全限值字段，尽管领域类型支持这些字段。
7. `registerComponent()` 在 Supabase 可用时会尝试共享元件，目前没有单独的用户确认步骤。

建议把 Datasheet 导入拆为两个明确阶段：

- **图形定义阶段**：名称、符号、引脚、默认属性。
- **仿真模型阶段**：模型类型、模型正文、模型名、引脚顺序、参数映射和验证电路。

不要让 AI 未经校验直接生成并执行任意 SPICE 文本。模型应先展示、校验、试运行，再进入可信元件库。

### 6.3 手工连线

手工连线主要由 `useMouseInteraction` 和 `useWiring` 共同完成：

1. `WIRE` 工具下点击第一个端口，记录起点。
2. 点击空白处时按水平/垂直方向添加中间折点。
3. 点击第二个端口时自动补最后一个正交折点。
4. `addWire()` 写入端点绑定和 `points`。
5. `WireLayer` 根据实时端口坐标和中间点渲染折线。

连线的电气含义是“两个端口属于同一个网络”。当前模型不支持独立的网络节点、网标、总线或悬空线段，因此所有有效导线都必须从元件端口到元件端口。

### 6.4 自动布线

自动布线有两个入口：

- `AUTO_WIRE` 工具依次点击两个引脚，只创建一条自动路径。
- `Magic Route` 对所有已有导线重新规划中间路径。

应用层调用 `schematicRouter.route()` 后，默认 A* 适配器会：

1. 根据元件旋转后的引脚位置估算障碍区域。
2. 将已有导线转换为占用和交叉代价。
3. 将坐标映射到规则网格。
4. 使用当前版本的 A* 策略搜索路径。
5. 返回画布坐标中的正交折点、交叉关系和结构化诊断。

画布、导入器和元件移动逻辑只依赖 `SchematicRouter` 接口，不直接引用内部 A* 实现。

路由算法修改风险较高，至少需要覆盖双端元件、单端 GND、多引脚 IC、旋转元件、已有导线交叉、无解回退和大画布性能。

### 6.5 SPICE 网表生成与仿真

```mermaid
flowchart LR
    Config[SimulationConfig]
    Directive[getSimulationDirective]
    Circuit[components + wires + definitions]
    Generator[generateSpiceNetlist]
    UF[Union-Find 合并端口网络]
    Text[器件行 + 模型 + PRINT + END]
    Service[SimulationService]
    Worker[隔离 Web Worker]
    Wasm[ngspice -b input.cir]
    Output[stdout / stderr]
    Parser[parseSpiceOutput]
    Data[SimulationData + NetlistResult]
    Graph[图表 / 表格 / 探针]

    Config --> Directive --> Generator
    Circuit --> Generator --> UF --> Text --> Service --> Worker --> Wasm --> Output --> Parser --> Data --> Graph
```

#### 电气网络构造

`netlistGenerator.ts` 使用 Union-Find：

1. 每个 `componentId:portId` 是一个初始集合。
2. 每条导线合并两个端口集合。
3. 与 GND 端口同集合的网络命名为 `0`。
4. 其他集合依次编号为 `1`、`2` 等。

视觉路径不会影响电气网络。两条导线在画面中交叉，也不会仅因为坐标相交而自动电气连接。

#### 器件输出

生成器按元件类型输出 R、C、L、V、I、D、Q、M、B 或 X 器件行，并记录画布实例到 SPICE 实例名的映射。当前 SPICE 名称按类型重新计数生成，不直接使用用户可见 `designator`，所以依赖 `V1` 等名称的 DC Sweep 配置要关注生成顺序。

使用到的半导体或子电路模型会从 `services/spiceModels.ts` 追加。`simulation/models/ModelRegistry.ts` 负责声明各器件希望打印的电压、电流等探针，生成器据此创建 `.PRINT`。

#### WASM 执行

`SimulationService` 从 `${import.meta.env.BASE_URL}spice/` 加载 `ngspice.js` 和 `ngspice.wasm`，因此同时兼容本地 `/spice/` 与 Pages `/circuitflow/spice/`。每次运行会终止上一个 Worker，创建虚拟 `input.cir`，然后执行：

```text
ngspice -b input.cir
```

stdout 用于结果解析，stdout/stderr 共同进入调试日志。当前没有公开的取消接口和超时机制；NGSPICE 不结束时，调用方会持续等待。

#### 输出解析

`spiceParser.ts` 识别以 `Index` 开头的 NGSPICE 文本表头和数值行，并提取形如 `name = value` 的 `.meas` 结果。若后续表格列名与第一张表不同，解析器会停止读取，当前不支持在一个输出中组合多个不同表格。

### 6.6 结果展示和探针

仿真成功后：

1. `useSimulationRunner` 把 `SimulationData` 和 `NetlistResult` 写入 Context。
2. `SimulationOverlay` 打开结果面板。
3. `useGraphSystem` 管理可拆分窗格和每个窗格的变量列表。
4. D3 图表负责坐标轴、曲线和交互。
5. 画布探针通过 `NetlistResult.nodeMap/componentMap` 将点击对象转换成变量名。

探针支持节点电压、两节点差分电压、元件电流和元件详情。`VariableManager` 可以计算 `v(a,b) = v(a) - v(b)`。目前如果请求变量不存在且无法合成，会创建全零列以保持图表不崩溃；这可能把“探针没有输出”误显示为“真实结果为零”，后续应改为显式缺失状态或错误提示。

## 7. 辅助系统

### 7.1 撤销与重做

`hooks/useHistory.ts` 最多保存 50 个快照，目前快照只含 `components` 和 `wires`。它不包含视口、仿真配置、报告、自定义元件和虚拟网格。

动作代码中必须在修改前保存快照。当前部分动作的 `saveSnapshot()` 调用顺序与 React 异步状态更新混用，例如 `addWire()` 先调度更新再保存快照，建议用自动化测试确认连续加线、撤销和重做的实际行为。

### 7.2 保存与导入导出

- `storageAdapter.ts` 当前实现为 localStorage，键前缀是 `circuitflow_`。
- `useCircuitPersistence.ts` 提供命名保存/读取和 JSON 下载/上传。
- 云端保存函数目前只是占位，需要鉴权和数据表设计后才能使用。

### 7.3 自动检查

`services/auto-checker/` 当前检查：

- 是否缺少 GND。
- 是否存在浮空引脚/连接问题。
- 电压源是否过高。

`services/modelValidation.ts` 会在仿真后结合元件 datasheet/属性，检查电阻、电容、二极管、晶体管等的电压、电流和功耗风险。自动检查默认关闭，打开后在编辑变化 1 秒后执行；仿真结果更新时也会触发检查。

### 7.4 AI Agent

AI Agent 分为 builder 和 auditor 模式，可通过工具执行添加、移动、删除、连接、模板布局、仿真、设计检查、画布截图和报告保存。它通过 `useAgentTools` 调用与人工编辑相同或相近的电路动作。

当前限制：

- `googleSearch` 工具只返回模拟占位结果，并未实际搜索。
- 浏览器直接调用 Gemini，构建时写入的 Key 会进入前端产物，不能视为秘密。
- 部分工具参数和响应仍大量使用 `any`。
- 仓库中存在新旧 AI/分析入口并存的情况，扩展前应优先沿 `context/agent/` 主链路开发。

### 7.5 Supabase

Supabase 是可选能力，未配置时应用会正常降级。当前 `lib/supabase.ts` 读取 `process.env.NEXT_PUBLIC_SUPABASE_*`，但项目是 Vite，`vite.config.ts` 也没有注入这两个变量，因此按现状通常无法启用。后续应统一改为 `import.meta.env.VITE_SUPABASE_URL` 和 `VITE_SUPABASE_ANON_KEY`，并同步更新环境变量文档。

## 8. 常见扩展操作

### 8.1 新增一个基础可仿真元件

建议按以下顺序完成：

1. 在 `types.ts` 确认或扩展 `ComponentDefinition.symbol` 类型。
2. 在 `constants.ts` 添加定义、默认参数、引脚 ID 和坐标。
3. 在 `components/canvas/symbols/` 实现符号，并在 `SymbolShape.tsx` 注册。
4. 在 `services/unique-naming/` 配置合理的 designator 前缀。
5. 在 `services/netlistGenerator.ts` 定义 SPICE 前缀、引脚顺序和参数格式。
6. 如需模型，在 `services/spiceModels.ts` 添加 `.MODEL` 或 `.SUBCKT`。
7. 如需电流/功率分析，在 `simulation/models/` 添加模型并注册到 `ModelRegistry.ts`。
8. 在属性面板中确认参数可以编辑。
9. 用最小验证电路检查网表和 NGSPICE 输出。
10. 增加网表快照和解析测试。

引脚 ID 必须跨符号、连线、网表生成、探针和模型保持一致。SPICE 子电路的引脚顺序不能从画面左右位置推断，应显式定义。

### 8.2 让 Datasheet 元件真正可仿真

建议扩展元件定义，例如引入独立字段：

```ts
interface SpiceDefinition {
  kind: 'primitive' | 'model' | 'subcircuit';
  modelName: string;
  modelText?: string;
  pinOrder: string[];
  instancePrefix: string;
  parameterMap?: Record<string, string>;
}
```

随后需要同步修改：

1. Datasheet AI 的响应 schema 和提示词。
2. 导入后的模型预览、人工修订与确认界面。
3. `ComponentDefinition` 和电路文件版本。
4. `netlistGenerator.ts` 的通用实例化逻辑。
5. 模型名冲突、非法文本和缺失引脚校验。
6. 保存、加载和共享元件的数据结构。
7. 一个自动生成的最小 SPICE smoke test。

推荐优先支持“用户粘贴厂商 `.MODEL/.SUBCKT` + 人工映射引脚”，再让 AI 辅助提取。仅从 PDF 自动推断完整宏模型的可靠性不足。

### 8.3 增加 AC 分析

AC 分析首版已经接入：

- `SimulationConfig` 支持 `AC`。
- 配置弹窗支持 decade/octave/linear、点数、起止频率。
- `getSimulationDirective()` 生成 `.AC`。
- 电压源属性包含 `ac_magnitude` 和 `ac_phase`。
- 网表生成器为 AC 请求 `VDB(...)`，现有文本解析器可以生成幅频数据。
- CIR 导入器可以解析 `.AC` 和内置 LM741/LF356 的 `X` 实例。

后续仍需要补充相位/复数输出、对数频率轴、自动 -3 dB 标记和完整的 AC 探针语义。

### 8.4 修改交互工具

新增工具时通常需要同步：

- `ToolType`。
- 工具栏按钮与快捷键。
- `CircuitContext` 切换工具时的清理逻辑。
- `useMouseInteraction` 的按下、移动、释放状态机。
- `Canvas` 的光标和交互覆盖层。
- 工具切换后的临时状态取消逻辑。

`useMouseInteraction.ts` 已经承担较多互斥状态。新增复杂工具时，建议像 `useWiring`、`useMove` 一样提取独立 Hook，而不是继续增加大段分支。

### 8.5 修改自动布线

新算法应实现注册表要求的路由函数，并保留版本 metadata。测试时不要只检查“返回了路径”，还要验证：

- 起终点准确连接引脚。
- 所有线段正交且对齐网格。
- 不穿越元件障碍。
- 同向重叠和垂直交叉符合成本规则。
- 无解时行为可预测。
- 路径简化不会删除必要拐点。
- 大距离搜索不会明显阻塞主线程。

### 8.6 扩展电路文件格式

建议先建立：

```ts
interface CircuitFile {
  schemaVersion: number;
  appVersion?: string;
  circuit: CircuitState;
}
```

然后使用运行时 schema 校验，按版本执行迁移。任何新字段都要明确默认值，并验证旧文件、新文件、损坏文件和未知未来版本。

文件格式、`.cir` 导入、布局恢复和冲突处理的具体任务，见本文末尾的“15. 文件保存与导入实施记录”。

## 9. 已知风险与技术债

### 9.1 高优先级

1. **自定义元件缺少 SPICE 语义**：Datasheet 导入和通用自定义元件无法可靠仿真。
2. **前端 API Key 安全**：Vite 产物中的 Gemini Key 对访问者可见。公开 Pages 应让用户自行输入 Key，或通过受控后端代理调用。
3. **缺少自动化测试**：仓库没有测试运行器、测试脚本或 lint 脚本，网表、解析器和路由等高风险纯逻辑没有回归保护。
4. **TypeScript 类型与实际常量漂移**：`ComponentDefinition.symbol` 的联合类型没有完整覆盖常量中使用的正弦源、余弦源、运放和变压器符号。Vite 构建只转译，不会代替完整类型检查。

### 9.2 中优先级

1. 新工程 JSON 已有基础运行时校验和版本号，但仍缺少完整字段 schema 校验、旧/新格式迁移链和 CIR 差异同步。
2. 仿真 Worker 没有超时、用户取消和结构化错误结果。
3. `simulationService.ts` 与 `NgSpiceDebugModal.tsx` 存在相似的 WASM Worker 执行逻辑，容易行为分叉。
4. NGSPICE 解析器依赖文本表格格式，且不能组合不同列的多张表。
5. 缺失探针变量被补成全零列，可能掩盖网表或 `.PRINT` 错误。
6. 网表 SPICE 名称和画布 designator 分离，DC Sweep 等按名称配置的功能容易误指向。
7. 自定义定义与内置库在多个模块中手工拼接，建议形成统一的元件目录服务或选择器。
8. 撤销历史覆盖范围有限，且若干动作的快照时机需要测试。
9. Supabase 环境变量仍使用 Next.js 命名方式，在当前 Vite 配置下通常无效。
10. 运放网表和内置 LM741/LF356 宏模型可以运行；CIR 导入已支持这两个内置模型的 `X` 实例和 `.AC`，但任意厂商子电路仍不能直接映射。
11. LM741 当前是无增益带宽积、压摆率、输入共模和输出摆幅约束的简化行为模型，不能替代厂商完整模型。

### 9.3 维护性与性能

1. `services/netlistGenerator.ts`、画布鼠标交互和图表交互文件较大，后续应按明确领域拆分。
2. 自动布线保留许多历史版本，需区分生产版本、实验版本和可删除版本。
3. 仓库同时存在 `package-lock.json` 与 `pnpm-lock.yaml`，而 CI 使用 `npm ci`。团队应统一 npm，并以 `package-lock.json` 作为可复现安装依据，或统一切换到 pnpm，避免两套锁文件漂移。
4. 当前主 JS 包约 1.2 MB，NGSPICE WASM 约 4.2 MB。后续可对 AI、Monaco、D3 调试界面做懒加载，但这不阻塞功能开发。
5. `tsconfig.json` 未启用 strict，也没有独立 `typecheck` 脚本。

## 10. 建议开发路线图

### P0：先保护仿真正确性

1. 引入测试框架，为网表生成、SPICE 输出解析、变量合成和自动路由建立测试。
2. 设计自定义元件的 `SpiceDefinition`、引脚映射和模型校验流程。
3. 处理 GitHub Pages 上 Gemini Key 的安全策略，不在公开构建中放长期私钥。
4. 增加 `typecheck`，修正元件 symbol 类型与实现不一致。

### P1：补齐稳定性和产品能力

1. 为电路 JSON 增加版本、运行时校验和迁移。
2. 给 Worker 增加取消、超时、资源释放和结构化日志。
3. 合并正式仿真与调试弹窗的 NGSPICE 执行实现。
4. 完善 AC 相位、复数数据、对数频率轴和自动截止频率标记。
5. 修正探针缺失变量的错误表达。
6. 让网表名称与用户 designator 形成稳定、可追踪的映射策略。

### P2：扩展协作和体验

1. 完成 Supabase 鉴权、云端保存和共享审核。
2. 对重型模块做代码分割和懒加载。
3. 清理或归档旧路由算法和重复 AI 代码。
4. 增加网络标签、悬空线、接线点和总线等更完整的原理图语义。
5. 增加模型库管理、模型来源和许可证信息。

## 11. 推荐测试分层

### 11.1 纯函数单元测试

优先覆盖：

- `generateSpiceNetlist()`：节点合并、GND、每类器件行、模型去重、探针。
- `parseSpiceOutput()`：TRAN/AC/DC/OP、分页表头、错误日志、`.meas`。
- `calculatePortPosition()`：四种旋转。
- `ensureVariable()`：单端、差分、GND 和缺失变量。
- 自动检查器：缺地、浮空和额定值超限。
- 位号生成和 SPICE 值处理。

### 11.2 路由测试

使用固定输入对路径性质做断言，不宜只保存完整坐标快照。验证正交、避障、端点、交叉数、最大迭代和无解行为。

### 11.3 集成测试

准备小型电路 fixture：

- 直流分压器。
- RC 充电电路。
- 二极管整流。
- BJT/MOSFET 开关。
- 运放跟随器。

每个 fixture 同时验证生成网表、NGSPICE 是否成功和关键输出范围。

当前已加入两个轻量验证脚本：

- `scripts/verify-rlc-import.ts`：验证 CIR 导入、UIC、初值、网表、工程 JSON 和结果解析。
- `scripts/verify-active-lpf.ts`：验证 100 Hz 三阶有源低通的 AC 扫描和 -3 dB 截止点。
- `scripts/run-ngspice-wasm.cjs`：在 Node 中直接运行仓库内 NGSPICE WASM 的离线检查器。

### 11.4 浏览器端到端测试

验证拖放、连线、移动、撤销、保存/加载、运行仿真、添加探针和 Pages 子路径资源加载。NGSPICE WASM 在真实浏览器中的加载应作为发布前检查项。

## 12. 本地开发与部署检查

### 本地开发

```bash
npm ci
npm run dev
```

本地地址默认是 `http://localhost:3000/`，开发模式 base 为 `/`。

### 发布前

```bash
npm run build
npm run preview
```

发布前重点检查：

1. `dist/index.html` 中静态资源以 `/circuitflow/` 开头。
2. `ngspice.js` 和 `ngspice.wasm` 能从 `/circuitflow/spice/` 加载。
3. 一个最小电路能完成仿真并显示曲线。
4. 浏览器控制台没有 404、WASM MIME 或 Worker 错误。
5. GitHub Actions 使用 `npm ci`，因此依赖变更后应提交与 `package.json` 一致的 `package-lock.json`。

## 13. 后续开发检查清单

开始功能前：

- 找到该功能的领域数据归属，而不只是 UI 入口。
- 确认是否会改变电路文件格式。
- 确认是否影响节点、引脚顺序或网表名称。
- 确认本地 `/` 和 Pages `/circuitflow/` 两种路径。

完成代码后：

- 检查拖放、选择、移动、旋转和撤销是否回归。
- 查看生成的 SPICE 网表，而不只看画布效果。
- 用至少一个最小真实电路运行 NGSPICE。
- 检查仿真日志和缺失变量，不把零线默认当成正确结果。
- 验证 JSON 保存与重新加载。
- 运行类型检查、测试和生产构建。
- 在桌面和较窄视口检查工具栏、画布和结果面板。

## 14. 结论

CircuitFlow 已经具备清晰的原理图编辑与浏览器 SPICE 仿真主链路。后续开发最值得保护的核心不是单个 UI 组件，而是以下三个跨层契约：

1. **元件定义、实例和引脚 ID 的一致性。**
2. **画布连接关系到 SPICE 节点和器件行的确定性转换。**
3. **NGSPICE 输出变量到画布探针和图表的可追踪映射。**

只要新功能始终围绕这三个契约设计，并优先补上网表、解析器和路由测试，仓库就可以在保持现有本地开发与 GitHub Pages 部署方式的前提下稳步扩展。

## 15. 文件保存与导入实施记录

> 状态：P0 首版已实现（2026-12-08）；P1 的 JSON/CIR 差异核实与同步尚未实现。
>
> 操作指引见 `docs/RLC_TRANSIENT_WORKFLOW.md`。
> 运放与有源滤波器验证见 `docs/ACTIVE_THIRD_ORDER_LOWPASS_100HZ.md`。

### 15.1 已形成的设计结论

1. **CircuitFlow 工程 JSON 是教学项目的正式保存格式。**
   - 建议扩展名：`.circuitflow.json`。
   - JSON 负责保存可编辑画布、布局、仿真配置、模型引用和可选结果。
2. **`.cir` 是 SPICE 交换与执行格式，不是完整工程格式。**
   - 用于从外部 SPICE 工具导入。
   - 用于导出给 NGSPICE 或其他工具。
   - 不能可靠保存元件坐标、旋转、导线路径、图表和报告。
3. **正常教学流程只需要打开 JSON。**
   - 教师保存带布局和仿真设置的工程。
   - 学生打开 JSON 后直接运行，不需要额外导入 `.cir`。
4. **`.cir` 导入已有 JSON 属于高级“核实/同步”操作。**
   - 不能静默覆盖已有工程。
   - 必须先比较并显示差异，再由用户确认。
5. **默认不保存仿真结果。**
   - 保存工程时提供“同时保存仿真结果”选项，默认关闭。
   - 打开不含结果的工程不自动运行仿真。
   - 打开含结果的工程先显示历史结果，并标记其是否已过期。
6. **布局和电气内容使用不同的权威来源规则。**
   - 布局：JSON 优先。
   - 电气拓扑、参数、模型：默认以当前工程为准；只有用户明确选择“采用 CIR”时才更新。
   - 仿真设置：同步 CIR 时以 CIR 为准，但必须展示 UIC、最大步长、`.IC` 等变化。
   - 仿真结果：电气内容改变后必须标记过期。
7. **不允许 JSON 与 `.cir` 同时作为两份独立可编辑数据源。**
   - CircuitFlow 生成的工程以画布为可编辑源，网表是生成快照。
   - 无法完整转换为画布的复杂 CIR 可以保留为原始权威网表，此时画布只做尽力展示。
8. **第一阶段仍使用单文件 JSON，不立即引入 ZIP 工程包。**
   - 默认不保存结果通常体积可控。
   - 若后续需要携带大型仿真结果、外部模型附件或二进制数据，再升级为 ZIP 容器，内部继续使用同一套 JSON schema。

### 15.2 工程文件 schema v1

首版已把序列化与校验移到 `services/projectFile.ts`，实际结构如下：

```ts
interface CircuitFlowProjectV1 {
  format: 'circuitflow-project';
  schemaVersion: 1;
  appVersion?: string;
  meta: {
    name: string;
    description?: string;
    createdAt: string;
    updatedAt: string;
  };
  schematic: {
    components: CircuitComponent[];
    wires: Wire[];
    grids: VirtualGrid[];
    viewport: ViewportTransform;
    customDefinitions: ComponentDefinition[];
    reports: CircuitReport[];
  };
  simulation: {
    engine: 'ngspice';
    config: SimulationConfig;
  };
  spice: {
    source: 'generated' | 'imported';
    sourceFileName?: string;
    text: string;
    netlist: string;
    fingerprint: string;
  };
  results?: {
    savedAt: string;
    fingerprint: string;
    data: SimulationData;
  };
}
```

首版已经实现以下约束：

- 加载时校验工程结构和 `schemaVersion`，旧版 CircuitState JSON 会自动转换。
- `spice.text` 保存原始 CIR，`spice.netlist` 保存当前画布生成的网表快照。
- 仿真配置使用明确字段；旧配置会自动补上 UIC 默认值。
- 结果带有电路指纹，布局变化不影响指纹，电气参数、拓扑或仿真设置变化会使其失效。
- 保存时只写入与当前电路一致的仿真结果。

### 15.3 保存行为

保存对话框当前提供两个行为：

```text
保存工程（默认）
保存工程并包含仿真结果
```

保存流程：

1. 从当前 Context 收集电路、布局、仿真配置和模型。
2. 如果工程权威源是画布，重新生成 SPICE 网表。
3. 计算电气指纹和网表指纹。
4. 默认将 `results` 留空。
5. 若用户明确勾选保存结果，仅保存与当前指纹匹配的结果。
6. 下载 `.circuitflow.json`。

结果过期规则：

- 移动或旋转元件：不使电气结果过期。
- 修改元件参数、连接关系、模型或仿真配置：使结果过期。
- 结果过期后不能静默保存为当前结果，应提示重新运行或只保留“历史结果”。

### 15.4 导入模式

界面已区分三个入口，避免一个文件按钮猜测格式。

| 入口 | 文件 | 行为 | 状态 |
| --- | --- | --- | --- |
| 打开工程 | `.circuitflow.json` | 恢复布局、网表、仿真设置和可选结果 | 已实现 |
| 导入 CIR 为新工程 | `.cir`、`.sp`、`.net` | 解析为电路，自动布局，并保存原始 CIR | 已实现 RLC 子集 |
| 核实/同步 CIR | 已打开工程 + `.cir` | 比较差异，经用户确认后更新电气内容 | 未实现 |

`.cir` 导入新工程当前采用可编辑原理图模式。直接运行原始复杂 CIR 的模式属于后续工作。

导入完成后显示报告：

- 已识别元件、网络和生成的导线数量
- 已识别分析类型
- 是否包含 UIC、`.IC`、`.OPTIONS`、`.MEAS`、`.CONTROL`
- 不支持的语法
- 原始 CIR 已随工程保留

### 15.5 `.cir` 导入后的自动布局

第一版只要求可靠覆盖教学常用电路，不承诺任意 SPICE 都能完美还原布局。

处理步骤：

1. 合并行继续符，移除注释，但保留原始文本。
2. 解析元件、节点和瞬态分析指令。
3. 将 SPICE 节点 `0` 映射为 GND。
4. 按元件前缀和模型类型选择符号。
5. 使用“元件-网络”二部图分配层级。
6. 输入源放左侧，输出节点放右侧，GND 放底部。
7. 元件对齐现有 20px 网格，保留元件间距。
8. 对每个网络生成基础星形连接和正交折线；复杂布线整理尚未自动化。
9. 当前会重新编号 SPICE 节点，可读网络标签属于后续增强。
10. 完成后缩放到全部元件可见。

当前可编辑导入子集：

```text
R、C、L、V（DC/PULSE/AC）、I
LM741、LF356 子电路实例（X）
.TRAN、UIC、.IC、.AC
```

与内置 LM741/LF356 同名的 `.SUBCKT` 内容会被跳过，仿真时改用内置模型。其他自定义 `.SUBCKT`、`.MODEL`、`.OPTIONS`、`.MEAS`、`.CONTROL` 和复杂波形源会显示警告并保留在原始 CIR 中，但当前不会由画布重新生成。超出子集的原文不会被静默丢弃。

### 15.6 导入已有工程时的核实与冲突处理

比较前应把 JSON 和 CIR 都转换成标准电路表示，不能直接比较文本。比较时应忽略：

- 注释和空白
- 元件书写顺序
- 等价的数值写法，例如 `1k` 与 `1000`
- 不影响语义的格式差异

比较结果分为：

```text
MATCHED
ADDED
REMOVED
VALUE_CHANGED
TOPOLOGY_CHANGED
MODEL_CHANGED
SIMULATION_CHANGED
UNSUPPORTED
```

元件匹配优先级：

1. 工程中显式保存的 `spiceName` 与元件类型。
2. 外部 CIR 的位号与元件类型。
3. 引脚顺序和网络拓扑。
4. 仍无法唯一匹配时要求用户手动映射。

推荐操作：

```text
仅核实，不修改
采用 CIR 电气内容，保留 JSON 布局
取消
```

具体规则：

- 匹配元件沿用 JSON 的坐标和旋转。
- 新增元件放在附近空闲区域并自动布线。
- 删除元件前显示影响范围；删除后同时移除相关导线。
- 参数、拓扑和模型冲突默认不自动覆盖。
- 仿真设置变化必须单独展示，尤其是 UIC。
- 应用修改后使旧的仿真结果、报告和探针映射失效。
- 修改前保存撤销快照，并提供一个可恢复的工程备份。

### 15.7 实现任务拆分

本轮已完成 F-01 至 F-08 的首版实现；F-09 的核心逻辑和 NGSPICE WASM 仿真已通过自动验证，浏览器交互回归仍需人工检查。F-10 至 F-14 仍属于后续工作。

#### P0：工程文件和 RLC 闭环

| ID | 任务 | 主要文件 | 验收 |
| --- | --- | --- | --- |
| F-01 | 定义项目 schema v1 和运行时校验 | `types.ts`、新 `services/projectFile.ts` | 损坏文件、旧版本、未来版本都有明确结果 |
| F-02 | 实现保存/加载不带结果的项目 | `useCircuitPersistence.ts`、`FileControls.tsx` | 保存后重新打开，布局和配置一致 |
| F-03 | 将仿真配置写入 JSON | `useCircuitPersistence.ts`、`SimulationConfig` | TRAN/AC/DC/OP、UIC 和频率扫描字段可往返 |
| F-04 | 增加网表快照和指纹 | 新项目文件服务、`netlistGenerator.ts` | 重新生成网表与保存快照可比较 |
| F-05 | 实现可选保存仿真结果 | 项目文件服务、保存对话框 | 默认无结果；勾选后结果可恢复 |
| F-06 | 实现 `.cir` 解析的 RLC 子集 | 新 `services/spiceImport.ts` | R、C、L、V、GND 和分析指令可识别 |
| F-07 | 实现导入新工程的自动布局和布线 | `services/auto-wiring/`、布局服务 | RLC 电路可直接显示并连接 |
| F-08 | 实现导入报告和错误列表 | 新导入对话框 | 用户能看到识别结果和不支持项 |
| F-09 | 完成二阶 RLC 端到端测试 | 测试 fixture、浏览器验证 | 导入、仿真、保存、重开、导出全部通过 |

#### P1：JSON 与 CIR 的核实/同步

| ID | 任务 | 验收 |
| --- | --- | --- |
| F-10 | 建立标准电路语义比较 | 忽略注释、顺序和等价数值 |
| F-11 | 实现冲突差异报告 | 参数、拓扑、模型和仿真配置分别展示 |
| F-12 | 实现“采用 CIR、保留 JSON 布局” | 元件位置保留，新增元件自动放置 |
| F-13 | 处理 UIC 和原始指令同步 | `.tran ... uic`、`.ic` 不丢失 |
| F-14 | 处理结果失效和撤销 | 电气变化后旧结果不可冒充当前结果 |

#### P2：复杂 SPICE 与工程包

- 支持 `.CONTROL`、行为源、层级 `.SUBCKT` 和 `.INCLUDE`。
- 支持网络标签、节点合并和对复杂多引脚网络的专用布局。
- 评估 ZIP 工程包，用于携带大型结果和外部模型附件。
- 提供模型来源、许可证和可信度信息。

### 15.8 下一轮二阶 RLC 验收用例

建议使用欠阻尼串联 RLC 电路作为第一轮闭环用例，并特意包含 `UIC`，同时验证瞬态分析设置和初始条件不会在保存/导入中丢失。

```spice
* Second-order series RLC transient, UIC initial condition
V1 in 0 DC 0
R1 in n1 10
L1 n1 out 10m
C1 out 0 1u IC=1

.ic V(out)=1
.tran 1u 10ms 0 1u uic
.print tran v(out) v(in) i(V1)
.meas tran vout_min MIN v(out)
.end
```

验收标准：

1. 导入 `.cir` 后识别 V1、R1、L1、C1、节点 `in/n1/out/0` 和分析指令。
2. 画布自动生成合理布局，元件不重叠，导线连接正确。
3. 仿真配置显示 `TRAN`、`1us`、`10ms`、最大步长 `1us`、`UIC=true`。
4. 运行 NGSPICE 成功，得到二阶衰减振荡波形。
5. 默认保存工程时不包含仿真结果。
6. 检查 JSON 时能看到布局、UIC、原始 CIR 和网表快照，但 `results` 为空。
7. 重新打开 JSON 后布局不变，并再次成功运行仿真。
8. 勾选保存结果后，JSON 包含结果、指纹和时间信息。
9. 修改 R 或 C 后，旧结果被标记为过期。
10. 改动元件位置但不改电气属性时，旧结果仍可标记为有效。
11. 再次导入完全相同的 `.cir` 时，核实结果为无电气差异。
12. 修改 `.cir` 中的 R 值或增加元件后，导入显示明确冲突且不会静默覆盖。
13. 导出的 `.cir` 能在 NGSPICE 中产生等价的关键结果。

首轮验证结果：

- 第 1 至 10 项的核心逻辑已覆盖，NGSPICE WASM 仿真和结果解析已通过；浏览器交互仍需人工检查。
- 第 11 至 13 项依赖尚未实现的 P1 核实/同步和独立 CIR 导出功能。
- 当前实际仿真产生约 10,025 个采样点，解析器可以正常读取 `v(3)` 等输出变量。

### 15.9 审核清单

开始编码前请确认以下决策：

- [ ] 正式工程格式使用版本化 `.circuitflow.json`。
- [ ] `.cir` 只作为导入、核实和导出格式。
- [ ] 正常打开 JSON 时不需要再导入 `.cir`。
- [ ] 默认不保存仿真结果，仅显式勾选时保存。
- [ ] 布局冲突时以 JSON 为准。
- [ ] 电气冲突时先展示差异，只有用户确认后才采用 CIR。
- [ ] UIC、最大步长、`.IC` 等仿真设置必须可往返。
- [ ] P0 先完成单文件 JSON 和“CIR 导入为新工程”，核实/同步放到 P1。
- [ ] 下一轮验收案例采用 15.8 的二阶 RLC 瞬态电路。

## 16. 当前实现状态（2026-12-10）

### 16.1 本轮新增能力

| 功能 | 状态 | 说明 |
| --- | --- | --- |
| 有源三阶低通 CIR 导入 | 已实现 | 自动布局两个 LM741 和无源器件 |
| LM741/LF356 `X` 实例导入 | 已实现 | 按 `non/inv/V+/V-/out` 正确映射 |
| 内置运放 `.SUBCKT` 处理 | 已实现 | 匹配内置模型时跳过原文内部节点，仿真使用内置宏模型 |
| AC 频率扫描 | 已实现 | 支持 DEC/OCT/LIN、点数和起止频率 |
| AC 幅频结果 | 已实现 | 生成 `VDB(...)`，现有图形和文本解析器可读取 |
| VCC/VEE/VDD/VSS T 型电源端口 | 已实现 | 单脚 T 形符号，同名全局连接 |
| 隐式电源轨道 | 已实现 | 每个使用中的电源网络只生成一次 DC 源 |
| 显式电源抑制重复生成 | 已实现 | 已存在显式电源时不生成隐式电源 |
| 电源电压冲突检查 | 已实现 | 网表生成阻止冲突，自动检查显示 ERC 错误 |
| 简单电源源自动折叠 | 已实现 | 导入时把连接运放电源脚的 VCC/VEE 等简单 DC 源转换为 T 型端口 |
| `.cir` 示例统一目录 | 已实现 | RLC 和有源滤波示例都在 `public/examples/` |
| 电源符号形状 | 已修正 | 现在是顶部横杠加向下引脚的 T 形，不是十字 |

### 16.2 电源端口行为

支持的固定电源端口：

```text
VCC +12 V
VEE -12 V
VDD +5 V
VSS -5 V
```

同名端口的 `netName` 会自动归入同一个 SPICE 网络。例如多个 VCC 符号不需要彼此连线，网表只生成一个：

```spice
V__RAIL_VCC VCC 0 DC 12
```

规则：

1. 同名电源网络的电压必须一致。
2. VCC/VEE 等电源网络不能直接与 GND 网络短接。
3. 两个不同名称的电源网络不能通过导线合并。
4. 如果存在显式的 VCC/VEE 电压源，隐式电源不会重复创建。
5. 带 AC 幅度或复杂波形的源不会被自动折叠为电源端口。

### 16.3 示例文件

```text
public/examples/rlc-zero-input-underdamped.cir
public/examples/active-lpf-3rd-order-100hz.cir
```

有源滤波器示例导入后：

```text
元件：13
连接：21
SPICE 网络：10
运放：2 个 LM741
电源端口：VCC、VEE
导入警告：0
```

原文件中的简单 VCC/VEE 源会自动折叠成 T 型电源端口。原始 CIR 文本仍保存在工程中，重新生成网表时使用隐式电源轨道。

### 16.4 验证结果

有源三阶低通 AC 扫描：

```text
频点：401
10 Hz：  +6.020324 dB
100 Hz： +3.010079 dB
1 kHz： -53.978900 dB
```

验证闭环为：

```text
导入 CIR
→ 识别两个 LM741 和无源器件
→ 自动折叠 VCC/VEE
→ 自动布局和布线
→ 重新生成网表
→ NGSPICE WASM AC 仿真
→ 解析 401 个频点
→ 验证 100 Hz 的 -3 dB 截止点
```

电源端口专项验证：

- 隐式 VCC 和 VEE 源各生成一次。
- 显式 VCC 源存在时隐式 VCC 源被抑制。
- 同名 VCC 电压冲突会阻止网表生成。
- 电源冲突会出现在 ERC 结果中。
- 带隐式电源的运放跟随器网表可由 NGSPICE WASM 成功运行。

RLC 回归：

```text
元件：4
连接：5
网络：4
UIC 瞬态指令：.TRAN 1u 10ms 0 1u UIC
结果行数：10,025
```

生产构建 `npm run build` 通过。开发服务器可以正常加载两个 `.cir` 示例、电源符号和 AC 配置模块。

### 16.5 主要实现文件

```text
services/powerNets.ts
services/auto-checker/checks/power.ts
components/canvas/symbols/PowerPortSymbol.tsx
services/spiceImport.ts
services/netlistGenerator.ts
components/modals/SimulationConfigModal.tsx
simulation/control.ts
simulation/defaults.ts
scripts/verify-active-lpf.ts
scripts/verify-power-ports.ts
scripts/verify-rlc-import.ts
```

### 16.6 当前限制

1. 自动折叠只处理连接到运放电源脚、另一端接地、且不含 AC/波形的简单 DC 源。
2. 任意厂商 `.SUBCKT`、`.MODEL`、受控源和 `.CONTROL` 仍未形成可编辑导入。
3. AC 结果当前主要提供幅值 dB，未提供相位曲线和复数编辑视图。
4. 频率轴暂未使用对数坐标，也没有自动 -3 dB 标记。
5. LM741 仍是简化宏模型，不覆盖完整增益带宽积、压摆率、输入共模范围和输出摆幅。
6. 电源端口使用理想零阻抗隐式源，实际去耦和电源阻抗需要用户显式建模。
7. 浏览器端到端交互仍缺少自动化点击测试；目前完成了纯逻辑、网表、WASM 仿真和开发服务器模块加载验证。

### 16.7 后续任务建议

#### P0

- 增加浏览器端到端测试：导入两个 CIR、运行 AC/TRAN、保存并重新打开。
- 为电源端口增加可选去耦电容模板和电源电流探针。
- 增加 AC 对数频率轴和自动 -3 dB 截止频率标记。

#### P1

- 支持自定义电源名称和电源域。
- 支持任意受控源和厂商 `.SUBCKT` 的可编辑导入。
- 增加 AC 相位曲线与复数结果接口。
- 完善运放模型参数：供电轨、输出摆幅、增益带宽积和压摆率。
- 完成已有 JSON 工程与外部 CIR 的差异核实和同步。

### 16.8 工作区说明

截至本节记录时，本轮代码和文档尚未提交到 Git；用户原有的 `package-lock.json` 修改未被回退。开发服务器运行在 `http://localhost:3000/`。

## 17. 画布、保存与结果体验改进（2026-12-12）

### 17.1 现状分析

#### 1. 元件标签和 Properties

当前画布始终显示：

```text
上方：data.designator，例如 R1
下方：definition.label，例如 Resistor
```

具体问题：

- 元件类型无法隐藏。
- 最重要参数没有显示开关。
- 标签位置固定为元件上下方；元件旋转 90 度后，引脚改到上下方，标签仍停在上下方，容易与导线冲突。
- Properties 面板不能修改位号。

位号修改还需要区分“显示名”和“SPICE 名称”。当前网表生成器会按器件类型重新编号，例如画布显示 `R1` 时，网表中通常也是 `R1`，但改名后不保证同步。本次先提供受约束的显示位号编辑和唯一性检查，SPICE 名称统一属于后续网表身份重构。

#### 2. 默认连线方向

当前手工连线在起点和终点同时存在 X/Y 偏移时，按较长的方向优先选择第一段。因此较短轴方向可能先出现，不符合“默认横直”的稳定预期。应统一为首段水平、末段垂直。

#### 3. Save Project 文件夹

当前保存通过 `<a download>` 触发，文件名可指定，但保存目录由浏览器下载策略决定，应用无法强制选择。可行方案：

- 支持 File System Access API 的 Chrome/Edge 使用 `showSaveFilePicker()`，允许用户选择目录和文件名。
- Safari/Firefox 或不支持该 API 的环境继续使用浏览器下载回退。
- 用户取消选择时不自动触发下载，避免意外保存。

#### 4. 重新打开仿真结果

当前只有仿真成功时自动打开结果面板。关闭结果面板后，没有独立的“打开结果”按钮，只能重新运行。应增加一个在已有结果时启用的结果面板按钮。

#### 5. 结果图交互

当前底层已经支持：

- 左键拖框放大。
- 缩放历史。
- `Space` 回退一次缩放。
- `Ctrl+Space` 恢复全局视图。
- 鼠标悬停读数和游标。

当前缺少：

- 可见的 Pan/Zoom/Reset 控件。
- 滚轮缩放。
- 明确的“拖框放大”模式指示。
- 不依赖键盘的恢复原大小和回退按钮。

### 17.2 实施步骤

#### 第一步：画布标签与命名

- 为元件实例增加显示选项：`showParameters`、`showType`。
- 默认显示位号，隐藏类型；主参数显示开关默认开启。
- 主参数取元件定义属性中的第一个有效值。
- 旋转 0/180 度时标签位于上下方；旋转 90/270 度时标签位于左右侧。
- Properties 面板增加位号输入、唯一性校验和显示开关。
- 位号只允许字母开头、字母/数字/下划线，且在当前工程中不区分大小写唯一。

验收：

- 默认显示 `R1` 和 `1k`，不显示 `Resistor`。
- 打开显示类型后出现 `Resistor`。
- 90 度旋转后标签位于左右侧，不压住上下方导线。
- 位号可以修改，重复或非法名称被拒绝。

#### 第二步：默认水平优先布线

- 手工连线中间拐点统一采用水平优先。
- 直线连接时仍保持单段线，不引入多余折点。

验收：

- 起点与终点同时存在 X/Y 偏移时，第一段为水平、第二段为垂直。
- 同高或同列连接不产生多余拐点。

#### 第三步：保存目录选择

- 保存接口改为异步。
- 优先使用 `showSaveFilePicker()`。
- 取消时保持保存对话框状态，不触发下载。
- 不支持 API 时回退到当前下载方式。

验收：

- Chrome/Edge 可以选择文件夹和文件名。
- 用户取消后不产生文件。
- Safari/Firefox 仍可正常下载工程。

#### 第四步：仿真结果入口

- 工具栏增加“Open Results”图标按钮。
- 只有存在仿真结果时启用。
- 点击只打开已有结果，不重新运行仿真。

验收：

- Run 后自动打开结果。
- 关闭结果面板后，可以通过按钮重新打开。
- 没有结果时按钮禁用并有明确的 Tooltip。

#### 第五步：结果图控制

- 在图表右上角增加 Pan、Box Zoom、Zoom In、Zoom Out、Back、Reset 控件。
- 滚轮以指针位置为中心缩放。
- Pan 模式左键拖动平移。
- Box Zoom 模式左键拖动选择区域并放大。
- Reset 恢复完整数据范围。
- Back 使用现有缩放历史返回上一步。

验收：

- 不依赖键盘即可完成平移、放大、局部放大和恢复原大小。
- 每个按钮有 Tooltip 和禁用状态。
- 多窗格图表各自维护自己的视图状态。

### 17.3 当前取舍

- 位号编辑首版只改变应用内显示名称；SPICE 器件名称仍由生成器管理。
- 保存目录选择依赖浏览器能力，纯前端无法保证所有浏览器都能任意写本地目录。
- 结果图首版继续使用线性坐标轴，不在此次改动中加入对数频率轴。

### 17.4 实施结果（2026-12-12）

| 项目 | 状态 | 实现说明 |
| --- | --- | --- |
| 主参数显示 | 已实现 | 默认显示 `R1 + 1k`，不再默认显示 `Resistor` |
| 类型显示开关 | 已实现 | Properties 中勾选后显示元件类型 |
| 参数显示开关 | 已实现 | 默认开启，可逐元件关闭 |
| 旋转后标签位置 | 已实现 | 0/180 度位于上下，90/270 度位于左右 |
| 位号显示和修改 | 已实现 | Properties 中编辑 Name，检查格式和大小写不敏感唯一性 |
| 水平优先连线 | 已实现 | 中间拐点采用水平后垂直；同列连接保持单段竖线 |
| 保存目录选择 | 已实现 | 支持 File System Access API 时打开系统保存选择器 |
| 保存兼容回退 | 已实现 | API 不可用或保存器失败时回退到浏览器下载 |
| 打开已有结果 | 已实现 | 工具栏新增 Activity 按钮，无结果时禁用 |
| Pan | 已实现 | 图表工具条选择 Pan 后左键拖动平移 |
| Box Zoom | 已实现 | 图表工具条选择 Box Zoom 后左键拖动选择区域 |
| 滚轮缩放 | 已实现 | 以鼠标位置为中心缩放 |
| Zoom In/Out | 已实现 | 图表右上角提供放大和缩小按钮 |
| 恢复原大小 | 已实现 | Reset 按钮恢复完整数据域 |
| 返回上一步缩放 | 已实现 | Back 按钮使用缩放历史 |
| Graph/Table | 已有功能 | 单窗格标题栏继续提供 Graph 和 Table 切换 |

### 17.5 相关实现文件

```text
components/canvas/CircuitComponent.tsx
components/properties/PropertyPanel.tsx
services/componentDisplay.ts
services/wireRouting.ts
hooks/useWiring.ts
services/fileSave.ts
context/circuit/hooks/useCircuitPersistence.ts
components/toolbar/groups/FileControls.tsx
components/toolbar/groups/SimulationControls.tsx
components/debug/graph/GraphCanvas.tsx
components/debug/graph/hooks/useGraphInteraction.ts
scripts/verify-ui-behaviors.ts
```

### 17.6 验证结果

- 默认显示选项测试通过：参数显示、类型隐藏。
- 主参数提取测试通过：电阻优先显示 `resistance`。
- 位号格式和重复名称校验测试通过。
- 水平优先连线测试通过，同列和同行连线保持单段。
- `npm run build` 通过。
- RLC 和有源滤波器既有回归测试继续保留。

仍需人工完成的浏览器交互验证：

- 在 Chrome/Edge 中选择保存目录并写入工程。
- 在 Safari/Firefox 中确认保存回退。
- 旋转元件后检查标签和导线是否没有视觉重叠。
- 在真实结果图上检查 Pan、框选放大、滚轮缩放、Back 和 Reset。

### 17.7 本轮限制

1. 位号改名目前只影响应用显示和工程保存，SPICE 器件名称仍由生成器重新编号。
2. 保存目录选择只在支持 File System Access API 的浏览器中可用。
3. 图表仍为线性坐标轴，没有 Bode 专用的对数频率轴。
4. 图表控制目前是每张图独立视图，尚未增加跨窗格同步缩放。

## 18. Probe 交互修复（2026-12-12）

### 18.1 原问题

1. 工具栏 Probe 按钮只设置 `activeTool = PROBE`，没有设置目标图表窗格和探测类型，因此只显示光标，点击画布没有反应。
2. 问号来自画布的 CSS `cursor: help`，容易被误解为帮助或查询功能。
3. 电压探针的命中测试只检查元件引脚，没有检查导线，因此“点击导线测电压”实际不可用。
4. 在多图表窗格下，从非活动窗格启动探针时，结果可能写入另一个活动窗格。

### 18.2 修复内容

- 工具栏 Probe 按钮改为弹出明确菜单：
  - Voltage Probe
  - Current Probe
  - Component Details
- 没有仿真结果时 Probe 按钮禁用，并提示先运行仿真。
- 启动某个探测模式时，自动选中启动它的图表窗格。
- 电压探针支持：
  - 点击元件引脚。
  - 点击任意导线。
  - 从一个节点/导线拖到另一个节点/导线生成差分电压。
- Probe 模式光标从 `help` 改为 `crosshair`。
- 电压探针悬停导线时增加蓝色高亮。
- 增加 Activity 结果按钮后，可以在关闭结果面板后重新打开结果再启动 Probe。
- 完成一次电压或电流探测后自动回到 Move 工具，避免工具停在无模式状态。
- 点击任意结果窗格会将其设为活动窗格，工具栏 Probe 会把变量加入该窗格。

### 18.3 现在如何使用

#### 方法 A：工具栏 Probe

1. 运行一次瞬态或 AC 仿真。
2. 点击工具栏 Probe 图标。
3. 选择 `Voltage Probe`、`Current Probe` 或 `Component Details`。
4. 画布进入准星模式后点击目标。

#### 方法 B：结果图 Y 轴

1. 打开 Simulation Results。
2. 在目标图表窗格点击 Y 轴 `+`。
3. 选择 `Add Voltage Probe`、`Add Current Probe` 或 `Add from Component Detail...`。
4. 点击目标导线、引脚或元件。

#### 电压探针

- 点击一根导线：添加该网络相对 GND 的电压。
- 点击元件引脚：添加该引脚连接的 SPICE 节点电压。
- 从一个节点/导线拖到另一个节点/导线：添加差分电压 `v(a,b)`。

#### 电流探针

- 必须点击元件本体，不能点击导线。
- 电压源使用 `i(V...)`。
- 带有电流模型的元件使用 `@R1[i]` 等器件电流。
- 没有电流模型的元件不会生成有效曲线。

#### Component Details

- 点击元件打开 Inspect 菜单。
- 菜单只展示 `ModelRegistry` 中已有模型支持的变量。
- 运放目前尚未注册元件详情模型，因此运放详情菜单可能为空；其电源和输出节点仍可以使用电压探针。

### 18.4 验证

- `npm run build` 通过。
- Probe 菜单、导线命中和活动窗格选择相关文件没有新增 TypeScript 错误。
- 仍需在真实浏览器中手工验证：
  - 点击导线生成电压变量。
  - 拖两个节点生成差分电压。
  - 从 Split Graph 的非活动窗格启动探针，变量进入正确窗格。

## 19. Probe List Manager（2026-12-12）

### 19.1 新行为

- 仿真完成后不再自动把全部变量加入图表。
- 新仿真结果的当前活动图表窗格默认为空。
- 工具栏仿真设置齿轮后面新增 `Manage Probes` 按钮。
- 按钮只在存在仿真结果时可用。
- 管理面板只修改当前活动图表窗格。

### 19.2 双栏面板

```text
┌──────────────────────────────┬──────┬──────────────────────────────┐
│ All Signals                  │  >   │ Current Probes               │
│ 按元件分组                    │  <   │ 当前窗格的曲线列表             │
└──────────────────────────────┴──────┴──────────────────────────────┘
```

左栏：

- 展示全部可用仿真信号。
- 排除 `time`、`frequency` 和当前 X 轴变量。
- 按元件位号自然排序，例如 R1、R2、R10。
- 元件变量包括节点电压和器件电流，如 `v(1)`、`vdb(7)`、`@R1[i]`、`i(V1)`。
- 无法唯一归属到元件的信号归入 `Nets / Other`。
- 已加入右栏的信号在左栏保留，但显示为已选状态。

右栏：

- 保存当前图表窗格的 probe 变量。
- 保持用户加入顺序。
- 可清空全部 probes。

### 19.3 操作

- 单击条目进行多选。
- 点击中间 `>` 按钮把左栏选中信号加入 probes。
- 点击中间 `<` 按钮移除右栏选中 probes。
- 从左栏拖动信号到右栏可以快速加入。
- 从右栏拖动信号到左栏可以移除。
- 双击左栏信号加入，双击右栏信号移除。

### 19.4 实现位置

```text
components/modals/ProbeListModal.tsx
services/probeList.ts
components/toolbar/groups/SimulationControls.tsx
context/circuit/hooks/useCircuitSimulation.ts
components/ui/Modal.tsx
```

### 19.5 验证

- 按元件分组的纯函数测试通过。
- 时间轴和频率轴变量会被排除。
- `npm run build` 通过。
- Probe Manager、工具栏按钮和信号聚类没有新增 TypeScript 错误。
- 双栏拖放和真实曲线更新仍需要浏览器人工验收。

## 20. Probe List 画布联动（2026-12-12）

### 20.1 浮动面板

Probe List 已从阻塞式 Modal 改为非模态浮动面板：

- 没有全屏遮罩。
- 可以通过顶部标题栏拖动。
- 拖动范围受浏览器窗口边界限制。
- 面板外部的画布保持可见。
- 关闭面板会清除画布预览。

### 20.2 信号预览

新增临时状态：

```ts
type ProbePreview =
  | { kind: 'voltage'; variable: string; nodes: string[] }
  | { kind: 'current'; variable: string; componentId: string };
```

行为：

- 鼠标悬停左栏或右栏信号时，在画布上显示临时预览。
- 单击信号时固定预览，直到选择其他信号或关闭面板。
- 双击仍然执行加入/移除 probe。
- 拖动信号时也会显示对应的画布预览。
- 无法映射到当前画布的变量会显示 `Preview unavailable`。

### 20.3 电压和电流提示

电压变量：

- 识别 `v(...)`、`vdb(...)`、`vp(...)`。
- 用蓝色/青色高亮关联导线和引脚。
- 差分电压同时标记两个节点。
- 在关联导线最长线段的中点旁边显示 `V` 探针徽标，并通过短引线连接到导线。
- 徽标内显示变量或别名，例如 `v(3)`、`v(1,3)`、`vout`。

电流或器件变量：

- 识别 `i(V1)`、`@R1[i]`、`@L1[flux]` 等。
- 用橙色虚线框高亮对应元件。
- 在元件右上方显示 `I` 探针徽标，并通过短引线连接到元件。

该预览只使用现有 `nodeMap` 和 `componentMap`，不会重新运行仿真或修改网表。

### 20.4 实现文件

```text
services/probePreview.ts
components/canvas/layers/ProbePreviewLayer.tsx
components/modals/ProbeListModal.tsx
components/canvas/Canvas.tsx
context/circuit/hooks/useCircuitState.ts
```

### 20.5 验证

- 电压/电流变量解析测试通过。
- 电压变量到画布引脚的映射测试通过。
- 元件分组和 X 轴过滤测试通过。
- `npm run build` 通过。
- 仍需在真实浏览器中人工确认：
  - 拖动浮动面板不会选中画布内容。
  - 悬停电信号时导线高亮。
  - 悬停电流信号时元件高亮。
  - 关闭面板后预览清除。

## 21. 信号过滤与命名（2026-12-12）

### 21.1 功率和磁链过滤

Probe List 左栏新增两个复选框：

- `Power [p]`
- `Flux [flux]`

默认都未勾选，因此以下变量默认不出现在左栏：

```text
@R1[p]
@C1[p]
@L1[p]
@L1[flux]
```

勾选后重新参与按元件分组。右栏中已经存在的 probe 不会被隐藏或删除。

### 21.2 信号命名

在 Probe Manager 中单击任意信号后：

1. 底部显示 `Signal name` 输入框。
2. 输入显示名称，例如 `vout`。
3. 按 Enter 或移出输入框完成保存。
4. `Clear name` 可恢复使用原始 SPICE 变量名。

规则：

- 名称最多 40 个字符。
- 多个 probe 不能使用相同显示名称，比较时不区分大小写。
- `vout` 只是显示别名，不改变 `v(3)`、`vdb(7)` 等真实仿真变量。
- 别名随 `.circuitflow.json` 工程文件保存。

### 21.3 画布标记

命名后，画布增加持久探针徽标：

- 电压别名使用蓝色 `V` 徽标，引线连接到关联导线中段。
- 电流/器件别名使用橙色 `I` 徽标，引线连接到对应元件。
- 多个别名落在同一位置时，标签自动纵向错开。
- 悬停信号时的临时预览优先显示当前别名。
- 没有网表映射或仿真结果时，别名仍保存在工程中，但画布标签需要下一次仿真映射后才显示。

### 21.4 实现位置

```text
services/probeList.ts
components/modals/ProbeListModal.tsx
components/canvas/layers/ProbeAliasLayer.tsx
components/canvas/layers/ProbePreviewLayer.tsx
services/projectFile.ts
context/circuit/hooks/useCircuitPersistence.ts
```

### 21.5 验证

- 默认隐藏 `[p]` 和 `[flux]` 的测试通过。
- 勾选过滤条件后两类变量重新出现的测试通过。
- Probe alias 写入和读取 `.circuitflow.json` 的测试通过。
- `npm run build` 通过。
- 仍需浏览器人工确认别名标签的位置和拖拽面板同时使用时的视觉效果。

## 22. 元件标签碰撞布局（2026-12-12）

### 22.1 当前机制

电源、GND 及普通元件现在使用自动标签布局器：

- 纵向候选：电源端口标签位于符号上方，GND 标签位于符号下方，普通元件名称在符号上方、参数在下方。
- 横向候选：名称放在左侧，参数和类型放在右侧。
- 每个候选会计算文字包围盒与以下对象的碰撞：
  - 所有导线线段。
  - 附近其他元件的 100 × 100 交互区域。
- 选择碰撞分数较低的布局。
- 分数相同时保持纵向布局。

实现位置：

```text
services/labelLayout.ts
components/canvas/CircuitComponent.tsx
```

### 22.2 普通电压源

`.circuitflow.json` 中的普通 `voltage_dc`，例如纵向放置的 V2，也会进入碰撞布局判断。如果上下位置被竖直导线穿过，会自动选择左右布局。

### 22.3 为什么没有自动旋转元件

自动改变元件旋转角会移动引脚坐标，但已有导线路径不会自动重新布线，容易造成连接点位置突变。因此当前只自动切换文字布局，不擅自旋转电源或 GND 符号。

如果需要改变符号本体方向，仍通过右键或 `R` 显式旋转。

### 22.4 验证

- 默认电源纵向标签布局测试通过。
- 纵向标签被导线穿过、横向布局无碰撞时，自动选择横向的测试通过。
- 导入 RLC 工程中的普通纵向电压源 V2 会选择横向标签布局。
- `npm run build` 通过。
- 仍需在真实画布上检查较复杂网络中多个文字标签之间的视觉间距。

## 23. CIR 导入布局与接地优化（2026-12-13）

本节记录 `active-lpf-3rd-order-100hz.cir` 导入检查后的修正，后续修改导入布局和自动布线时应保留这些约束。

### 23.1 紧凑标签

普通元件不再固定把名称和参数放在离符号很远的位置，而是与电源、GND 一样进入 `labelLayout` 碰撞布局：

- 所有元件先计算纵向和横向两组标签候选。
- 普通元件纵向默认使用名称在上、参数在下；旋转 90/270 度后改由横向候选表达，避免文字落在上下引出线上。
- 标签包围盒继续检测导线和其他元件区域；被碰撞时自动改用另一组候选。
- 普通元件的默认上下间距已收紧，减少小电路缩放后标签与符号脱节的感觉。
- GND 和 T 型 VCC/VEE 端口使用各自更短的专用偏移。

实现位置：

```text
services/labelLayout.ts
components/canvas/CircuitComponent.tsx
```

### 23.2 单一 GND 汇接

SPICE 网表中的节点 `0` 是全局参考地，不表示 CIR 中声明了多个独立地符号。导入器现在的规则是：

- 所有 CIR 节点 `0` 的端子共享同一个画布接地元件 `GND1`。
- 不再为每个接地元件生成 `GND1`、`GND2` 等独立符号。
- 每个接地端子仍保留一条到 `GND1` 的电气连接，网表生成时都会映射回节点 `0`。
- 接地点放在导入布局下方，连接路径使用障碍感知自动布线。

实现位置：

```text
services/spiceImport.ts
```

### 23.3 导入阶段自动布线

CIR 没有元件坐标，导入器必须先自动生成教学画布。当前导入路径统一调用 `findAutoWirePath()`，不再用单个折点代替布线：

- 路由时把电阻、电容、电感、运放、GND 和电源端口作为障碍区域。
- 连线从端口方向离开，并优先横平竖直。
- 导入阶段向路由器传入空的 `existingWires`，避免基于已有网络的 T 型接桥把两个本应独立的 SPICE 网络错误短接。
- 自动路由失败时回退到正交折线，同时在导入摘要中记录警告，不能静默丢弃连接。

实现位置：

```text
services/spiceImport.ts
services/auto-wiring/index.ts
scripts/verify-active-lpf.ts
```

### 23.4 验证

`active-lpf-3rd-order-100hz.cir` 当前验证结果：

- 导入 13 个非接地元件，仅生成一个 `GND1`。
- 生成 21 条连接，导入警告为 0。
- 所有导入导线线段均不穿过其他元件符号的测试通过。
- `.AC DEC 100 1 10k` 保留并成功生成网表。
- NGSPICE AC 验证结果仍在 100 Hz 左右达到约 -3.01 dB，1 kHz 阻带约为 -53.98 dB。

对应回归脚本：

```text
scripts/verify-active-lpf.ts
scripts/verify-rlc-import.ts
scripts/verify-ui-behaviors.ts
```

### 23.5 后续边界

- 当前优化解决的是“导线穿过元件符号”，共享接地网络的多条路径仍可能在公共主干上视觉重叠；若需要更像正式原理图的母线，应增加多端子网络总线布局，而不是让每个端子独立寻路到同一点。
- CIR 没有布局信息，导入后的位置由拓扑自动分配；用户微调位置后，工程布局应以 `.circuitflow.json` 保存，而不是从 CIR 重新推导。
- 通用厂商 `.SUBCKT`、任意受控源和多引脚子电路仍受当前 SPICE 模型映射能力限制。

## 24. 导线交叉、拖动联动与布线选型（2026-12-13）

本节记录原理图连线的可见语义、元件移动时的实时重路由，以及成熟第三方布线库的调研结论。

### 24.1 交叉与连接的区别

当前电气模型只把 `Wire` 两端的元件端口连接视为电气连接。两条导线在几何上相交，不会自动改变 SPICE 网络。画布现在按以下规则显示：

- 所有导线都连续绘制，不使用跨线缺口或断线效果。
- 不同网络交叉时不显示连接点。
- 同一网络发生几何交叉或分支接触时，显示实心蓝色连接点。
- 两条导线只是在同一个元件引脚上终止时，不再额外显示连接点。
- 普通浏览和拖动状态隐藏元件引脚圆点；只有连线或自动连线工具激活时才显示引脚提示，减少视觉噪声。
- 同网络判断使用导线端口的并查集，并合并同名 VCC/VDD 等电源网络和所有 GND 网络，不只依赖线条颜色或坐标接近。

实现位置：

```text
services/wireVisuals.ts
components/canvas/Wire.tsx
components/canvas/layers/WireLayer.tsx
```

重要边界：当前 `Wire` 结构没有独立的“导线交汇节点”或 `Junction` 对象。自动布线如果让新导线端点搭在另一根导线中间，网表生成器不会自动把两条网络短接。因此导入和手动自动布线不再把已有导线作为 T 型接入目标。若后续需要真正的导线中点分支，应新增 Junction 数据模型并显式拆分网络，不能只根据几何相交推断。

### 24.2 元件移动时的导线联动

拖动元件时，所有连接该元件的导线现在实时更新：

- 如果导线两端所属元件一起移动相同位移，直接平移导线的中间折点，保持原布线形状。
- 如果只移动一端，按新的端口位置和端口朝向外层重新寻路。
- 只处理与移动元件相关的导线，避免每次鼠标移动都重算整张原理图。
- 鼠标没有跨过新的吸附网格位置时跳过更新，减少无意义渲染和寻路。
- 寻路结果异常时回退到带端口引出方向的正交路径。

实现位置：

```text
services/wireMovement.ts
hooks/useMove.ts
context/circuit/hooks/useCircuitActions.ts
```

当前回归测试中，有源低通示例移动 R2 时涉及 3 条导线，单次更新平均约 0.2 ms。该数据来自 Node 环境的纯几何测试，浏览器最终帧率仍需在不同尺寸电路上人工检查。

### 24.3 当前布线代码来源

当前布线器是项目自己的实现，不依赖第三方连接器路由库。代码位于：

```text
services/auto-wiring/
├── astar.ts
├── cost.ts
├── geometry.ts
├── maps.ts
├── simplifier.ts
└── versions/
```

其核心是基于网格的 A* 搜索，结合端口方向、转弯成本、已有导线占用、障碍区域和路径简化。`versions/` 中保留了 v1.0 至 v1.6 的多个历史策略，因此维护时需要明确生产版本，避免在不同版本逻辑之间继续叠加修补。

### 24.4 第三方方案调研

调研时间为 2026-12-13，候选与结论如下：

| 方案 | 许可 | 能力 | 对本项目的适配判断 |
| --- | --- | --- | --- |
| `libavoid-js` / Adaptagrams libavoid | LGPL-2.1-or-later | 专门用于交互式图编辑器的对象避让连接器路由，支持正交路由、端口方向、障碍和形状移动后的增量更新，提供浏览器 WebAssembly | 技术上最接近，建议作为下一阶段候选。需要处理 WASM 在 GitHub Pages 子路径下的资源地址，并评估 LGPL 动态链接和分发义务 |
| JointJS `@joint/core` manhattan router | MPL-2.0 | 成熟 SVG 图编辑框架，内置 Manhattan/orthogonal 路由 | 路由能力可用，但采用它意味着迁移元件模型、事件系统和渲染架构，不建议为单一布线功能替换整个画布 |
| ELK / `elkjs` | EPL-2.0 OR GPL-3.0-or-later | 自动图布局和正交边布局，适合从图结构生成版面 | 更偏“整图重新布局”，不是用户拖动时的交互式连接器避障，不适合直接替代现有路由器 |
| maxGraph | Apache-2.0 | 浏览器图编辑框架，包含正交边和图形交互能力 | 可作为算法架构参考，但引入整套图编辑引擎的成本高于当前收益 |
| `@blocksuite/connector` | MPL-2.0 | 轻量正交 connector 和路径搜索 | 可参考实现，但更新活跃度和原理图端口语义需要额外验证，暂不作为生产依赖 |

参考链接：

- <https://github.com/Aksem/libavoid-js>
- <https://github.com/mjwybrow/adaptagrams>
- <https://docs.jointjs.com/api/routers/>
- <https://github.com/kieler/elkjs>
- <https://github.com/maxGraph/maxGraph>

### 24.5 SchematicRouter 统一接口（已实施）

默认布线版本仍为 `1.6.1`，但画布、导入器、元件移动和 Agent 连线已经不再直接依赖 `services/auto-wiring/`。它们统一通过 `services/routing/` 调用：

```text
services/routing/
├── types.ts
├── buildRouteRequest.ts
├── crossings.ts
├── astarSchematicRouter.ts
└── index.ts
```

接口输入：

- 起止元件端口、端口位置、端口方向和端口所属网络。
- 元件障碍的网格边界。
- 已有导线的完整折线和网络标识。
- 当前源网络和目标网络。
- 网格尺寸。

接口输出：

- `status`：`routed` 或 `failed`。
- `path`：正交路径折点。
- `crossings`：与已有导线形成的 `cross`、`overlap`、`touch` 关系，以及是否为同一网络。
- `diagnostics`：找不到路径、非正交路径、不同网络交叉或重叠等结构化诊断。

默认实现为 `AStarSchematicRouter`，内部适配现有 `1.6.1` 路由策略。`createSchematicRouteRequest()` 负责把项目元件、定义和导线转换成路由器输入，并复用共享的网络并查集 `services/portNetworks.ts`。

当前调用边界：

```text
components/canvas/hooks/events/useMouseInteraction.ts
context/circuit/hooks/useCircuitActions.ts
context/agent/handlers/circuitHandlers.ts
services/spiceImport.ts
services/wireMovement.ts
```

只有 `services/routing/buildRouteRequest.ts` 和 `services/routing/astarSchematicRouter.ts` 可以接触内部 `auto-wiring` 实现。后续替换路由器时，应保持 `SchematicRouteRequest`、`SchematicRouteResult` 和 `SchematicRouter` 稳定。

中期可以新增 `LibavoidRouterAdapter` 并放在 Web Worker 中评估：

- 保留现有 `Wire`、端口、SPICE 网络和 probe 数据结构。
- 把元件符号边界转换为 libavoid shape，把端口转换为 pin，把导线转换为 connector。
- 将 libavoid 返回的路由写入现有 `Wire.points`，不替换画布。
- 对比布线质量、移动刷新耗时、WASM 体积和 GitHub Pages 子路径加载。
- 在确认 LGPL 合规方案前，不把 libavoid 代码复制进仓库。

当前不建议为了“使用第三方库”直接替换 JointJS、maxGraph 或 ELK。它们解决的是更大的图编辑或图布局问题，而本项目的核心约束是电路端口语义、SPICE 网络、探针映射和导入布局，这些仍需要自己的适配层。

### 24.6 验证

新增 `scripts/verify-wire-interactions.ts`，覆盖：

- 不同网络交叉保持连续绘制，不显示连接点。
- 同一网络交叉显示连接点。
- 同一元件引脚上的多根导线不重复显示连接点。
- 移动已导入有源低通的 R2 时，相关导线折点实时更新。
- 有源低通导入、RLC 导入、UI 行为和 `npm run build` 回归通过。

新增 `scripts/verify-schematic-router.ts`，覆盖：

- 路由请求能由实际导入工程生成元件障碍、端口方向和网络键。
- 默认 A* 适配器返回正交路径、交叉关系和诊断数组。
- 不同网络交叉与同网络交叉的关系分类正确。
- 画布、导入器、移动逻辑和 Agent 连线不再直接引用 `findAutoWirePath()`。

## 25. 导线覆盖与冗余并联合并（2026-12-13）

### 25.1 逻辑去重

新增 `services/wireNormalization.ts`。它把每条 `Wire` 看作两个元件端口之间的无向边，并按路径长度选择保留边：

- 两条导线连接完全相同的端口时，只保留路径更直接的一条。
- 三条或更多导线形成闭环时，删除一条不承载新元件端口的冗余边。
- 删除前保证所有原本相连的元件端口仍然连通。
- 不会删除星形网络中的必要支路，因为删除后会断开某个元件端口。

规范化已接入以下入口：

- CIR 导入。
- `.circuitflow.json` 打开和浏览器缓存加载。
- 手工自动连线新增。
- `Magic Route` 全图重布线。
- 浏览器缓存保存和工程文件导出。

公共逻辑：

```text
services/wireNormalization.ts
services/wireOverlap.ts
services/wireOverlapResolver.ts
services/wireCleanup.ts
context/circuit/hooks/useCircuitActions.ts
context/circuit/hooks/useCircuitPersistence.ts
services/spiceImport.ts
```

`wireOverlap.ts` 不按整条 `Wire` 是否端点相同判断覆盖，而是先解析每条导线的完整折线，再把所有水平/垂直线段两两比较：

- 只有同方向、同坐标的线段才可能形成共线覆盖。
- 取两条线段区间的交集作为实际覆盖区间。
- 支持“一条线只覆盖另一条线中间一部分”的情况。
- 交叉但方向垂直的线段不计为共线覆盖。
- 根据端口并查集区分同网络覆盖与不同网络覆盖。

### 25.2 同网络共线合并显示

当前 `Wire` 数据模型没有独立的线中点 `Junction` 对象，因此星形网络在逻辑上仍需保留“中心端口到各元件端口”的多条导线。如果直接逐条绘制，公共主干会被重复画多次。

`wireVisuals` 现在把同网络、同坐标的同向线段划分为原子区间：

- 每个原子区间只由一个导线拥有者绘制。
- 页面看到的是单条共享主干，不会因透明度叠加变粗或变深。
- 逻辑上的多条 `Wire` 仍保留，因此 SPICE 网表连接、探针和元件端口连通性不受影响。
- 连接点仍按同网络交叉/分支显示，用于标识真实的网络汇接位置。

### 25.3 不同网络共线

不同网络不能合并，也不能共用同一条可见线。导入、工程打开和保存前优先执行实际改线：

- 对检测到的部分共线区间，尝试把冲突导线局部平移 `±20`、`±40`、`±60px`。
- 自动插入正交转接段，并保持原起点、终点和其他折线不变。
- 把冲突区间临时作为路由障碍，再尝试 A* 重布。
- 所有候选路径都必须通过元件符号穿越校验，才允许采用。
- 只有无法安全改线时，才使用 `16px` 平行偏移作为显示兜底。

实现位置：

```text
services/componentBounds.ts
services/wireOverlap.ts
services/wireOverlapResolver.ts
services/wireCleanup.ts
services/wireVisuals.ts
components/canvas/Wire.tsx
components/canvas/layers/WireLayer.tsx
```

### 25.4 验证结果

有源三阶低通示例在修复前的原始布局中检测到：

- `20` 处同网络共线覆盖。
- `4` 处不同网络共线覆盖。

经过实际改线和逻辑规范化后：

- `4` 处不同网络部分共线覆盖全部改线成功，未使用视觉偏移兜底。
- 同网络重复主干只绘制一次。
- 最终非过渡可见共线覆盖数量为 `0`。
- 有源低通 AC、RLC 导入、元件移动、UI 行为和 `npm run build` 回归通过。

对应测试：

```text
scripts/verify-wire-normalization.ts
scripts/verify-wire-overlap-resolution.ts
scripts/verify-wire-interactions.ts
```

### 25.5 后续边界

如果希望共享主干真正存储为“一条带多个分支的 Wire”，需要增加显式的 `Junction`/多端点导线模型，并统一修改：

- 工程文件 schema。
- 网表生成并查集。
- 导线命中测试与框选。
- 探针和网络高亮。
- 自动布线、移动和删除逻辑。

当前方案优先保持电气模型稳定，在不改变 SPICE 连接语义的前提下解决视觉覆盖和可安全删除的冗余支路。
