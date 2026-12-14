# Codex 动态 GPT 模型目录

`GET /codex/models` 返回当前用户和 API Key 有权使用的 GPT 模型。该入口使用现有 Aether API Key 鉴权及 `openai:responses` 格式权限，响应为 `application/json`。

网关每次查询已启用且可用的 `openai:responses` 候选渠道，按用户、API Key 和上游 Key 的权限过滤。网关根据实际映射的上游型号，在 `apps/aether-gateway/src/handlers/public/support/models/codex_models.json` 中精确匹配 `gpt-` 开头的模型卡片。此过程不请求上游，也不查询历史用量。

每个全局模型名只返回一次。例如 `vip-coding` 映射到 `gpt-6.2-sol` 时，返回卡片的 `slug` 和 `display_name` 均为 `vip-coding`，能力字段继承自 `gpt-6.2-sol`。没有匹配模板的模型会被跳过。没有符合条件的模型时返回 `{"models":[]}`。实际推理仍执行原有权限与路由检查。

## 客户端版本

`client_version` 是可选参数。使用相同的 API Key 且后台配置不变时，以下请求返回相同 JSON

```text
GET /codex/models
GET /codex/models?client_version=0.169.0
GET /codex/models?client_version=1.0.0
GET /codex/models?client_version=preview
```

官方卡片中的 `minimal_client_version` 等能力字段原样保留；客户端仍可自行判断其功能兼容性。更新快照不需要修改请求版本白名单。

## 配置 Codex

在已有的 provider 表中设置完整目录 URL，并保留原有推理地址与鉴权配置：

```toml
[model_providers.aether]
name = "OpenAI"
base_url = "https://aether.fawney.fun/v1"
model_catalog_url = "https://aether.fawney.fun/codex/models"
wire_api = "responses"
requires_openai_auth = false
env_key = "AETHER_API_KEY"

[features]
api_key_model_discovery = true
```

示例中的 `AETHER_API_KEY` 应由启动 Codex 的环境提供；已有其他鉴权方式时继续使用原配置。移除有效的 `model_catalog_json` 配置，否则本地目录文件会优先于远程 URL。修改客户端配置后重启客户端。

原有 `/v1/models` 普通列表与 `/v1/models?client_version=...` 的动态上游目录保持原有行为。

## 能力模板来源与更新

已有模板对应的模型和别名在后台调整后，下次查询目录即可生效。只有新增或更新能力模板才需要重新构建网关。

初始的 12 张模型卡片于 2026-11-18 从以下官方端点获取。

```text
https://chatgpt.com/backend-api/codex/models?client_version=0.169.0
```

2026-12-14 使用 Codex CLI 0.177.4 的 `codex debug models --bundled` 输出补入 `gpt-6.3-astra`，保留原有卡片。目录共 13 张卡片，保留完整 instructions、推理档位、工具配置和上下文限制。

更新时使用获得上游授权的凭据重新获取目录，将完整的 `{"models": [...]}` 响应替换到上述 JSON 文件，然后重新构建和发布 Aether。快照不会自动刷新；获取时使用的版本仅记录数据来源，不限制此入口接受的客户端版本。

协议依据：[官方模型目录实现说明](https://learn.chatgpt.com/docs/enterprise/roll-out-a-gateway#implement-the-catalog-endpoint)。
