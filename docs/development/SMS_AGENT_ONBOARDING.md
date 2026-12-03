# 给 SMS 接入一个学科 Agent

学校的约定是 **Agent 只能通过授权 API 使用学校数据**。数据库连接、登录会话、模型供应商密钥由 SMS 后端持有。工具接收具体业务参数，例如学号、日期或比赛名称。模型生成的 SQL、数据库账号和通用 SQL 执行工具都不属于接入接口。

## 收到新 Agent 后从这里开始

1. 从交付的代码或说明中找出学科、老师实际要完成的任务，以及现有的数据库、网络和工具依赖。把每个任务对应到已有 SMS 工具，标出确实缺少的能力。工具清单见 [SMS capabilities](../../modules/sms/server/capabilities.ts)。
2. 延用 SMS Chat 的登录会话和对话入口 `POST /api/agent/chat`。当前 `agentId` 用于记录执行来源；仅传一个新 ID 并不会切换学科提示词或收窄工具。需要区分学科时，在可信后端解析已登记的学科配置，把对应提示词用于该轮，将学科工具清单与 `chatTools(actor)` 取交集。创建、续聊、附件快捷入口及审批恢复都要遵守同一范围。见 [Chat 入口](../../server/api/agent/chat.post.ts)、[运行时](../../server/utils/agentChatRuntime.ts)。
3. 复用 `runChatLoop → runWorkerTurn`。隔离进程通过本轮 Unix socket 请求模型和业务工具；后端从登录态解析用户、学校和权限，校验本轮工具与参数，执行业务操作并记录审计。外来 Agent 若附带自己的数据库客户端，接入时把相应操作改为调用 SMS 业务能力。Worker 不可用时向老师返回可重试的失败。见 [调用校验](../../server/utils/chatWorkerClient.ts)、[生产隔离配置](../../scripts/chat-worker/sms-chat-worker@.service)。
4. 只有缺少业务能力时才增加工具。在 SMS 后端定义 `CapabilityDefinition`，填写输入结构、操作类型、权限和返回形式，注册进已有清单。查询按当前操作者的数据范围取数。写入复用已有业务校验，经过老师确认，取消即结束。前端沿用 Chat 的表单、审批和结果组件。见 [只读工具示例](../../modules/sms/server/studentAwardSearch.ts)、[需确认的写入示例](../../modules/sms/server/awardRegistration.ts)、[前端调用](../../modules/sms/app/composables/useSmsChat.ts)。

## 例子 · 数学老师上传竞赛奖状

查询奖项复用 `sms.awards.search`，登记复用 `sms.awards.register`。老师上传图片后，前端将上传所得文件路径作为 `awardCertificate`，连同 `message` 提交到 Chat 入口。后端验证文件访问权和登记权限，返回草稿。前端打开已有的获奖登记表，处理 OCR、名册匹配、同名选择和手动纠错。老师确认后，通过 `POST /api/agent/drafts/{id}/submit` 提交；取消时调用 `DELETE /api/agent/drafts/{id}`。其他学科可以走同一流程。见 [获奖登记卡片](../../modules/sms/app/components/sms/AwardDraftCard.vue)。

## 接入验收

用独立测试库和具有不同权限的测试账号，从新 Agent 的真实入口检查以下行为，再交付校内使用。

| 操作 | 应看到的结果 |
| --- | --- |
| 查询本人的授权班级，再查询范围外的学生 | 授权数据可见，范围外的学生资料不会返回 |
| 发起写入，然后取消、确认、重复提交 | 取消后无业务记录；确认后只有一次写入，记录关联到正确学生 |
| 更换学科入口，继续旧对话或提交待确认操作 | 后端按对话归属、当前用户权限及已实现的学科工具范围重新核对 |
| 在测试环境停用 worker，再发起需要工具的对话 | 界面提示失败；请求不会转由持有数据库凭据的本地模型循环执行 |

交付时列出复用及新增的工具、老师实际看到的操作、测试结果和仍待确认的权限。相关用例可从 [SMS 对话测试](../../modules/sms/test/chat-flow.test.ts) 和 [审批测试](../../test/unit/server/core/agentApproval.test.ts) 开始。

## 下次发给 Codex 的一句话

> 按本项目《学科 Agent 接入手册》接入下面这个 Agent。它服务于【学科或岗位】，老师需要用它【完成的任务】。这是现有代码或功能说明：【路径或附件】。
