# SiriLLM 小火箭完整版

仅在系统已能把 Siri 问题交给千问时使用。与仓库中的去广告模块独立，可单独安装。

在 Shadowrocket「配置 → 模块 → +」粘贴下面的地址并下载。模块的四条规则会自动引用同一份固定版本脚本，无需手动添加 JS。

```text
https://raw.githubusercontent.com/Akon5237/shadowrocket-adblock/main/siri-llm/SiriLLM.sgmodule
```

1. 停用其他接管千问的模块。为当前配置启用 HTTPS 解密，仅信任自己生成的证书，重新连接。
2. 对 Siri 说“问千问，小火箭自检”。收到校验码 `SR162` 表示本地脚本已处理请求。此步骤不调用外部模型。
3. 打开系统设置中的“千问 → 反馈与申诉”。确认出现 Siri 大模型面板后，选择服务商和模型，填写自己的 API Key，测试连接并保存。若看到普通申诉页面，请勿输入密钥。
4. 发起一次正常问答，在面板最近请求中确认所选模型的成功记录。

提问、上下文和图片可能发送到所选服务商，API 调用可能计费。设置及部分对话缓存在代理工具内。关闭相应功能或脚本未生效时，请求可能仍由千问处理。请勿提交个人密钥、证书或会话记录。

本目录基于 [baby (Yu9191) 的 siri-llm 1.6.2](https://github.com/githubdulong/Script/tree/0269e9de4ee4ccc120a6fe1585b68e760e9c0c45/BabyBackup/siri-llm) 适配，许可证见本目录 [LICENSE](LICENSE)。本版已做模拟测试，尚未在 iOS 真机上验证。
