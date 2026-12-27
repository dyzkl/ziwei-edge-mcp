# ziwei-edge-mcp 路 绱井鏂楁暟绔晶 MCP + Skill + DSH 鎻掍欢

绔晶绱井鏂楁暟 MCP Server锛岄檮甯?Agent Skill 涓?DeepSeek Harness 鍘熺敓鎻掍欢銆傚熀浜庡苟琛嶇敓鑷?[Renhuai123/ziwei-doushu](https://github.com/Renhuai123/ziwei-doushu)锛堜唬鐮?MIT锛屾暟鎹泦 CC BY 4.0锛夛紱鎺掔洏鍐呮牳浣跨敤 `iztro 2.5.8`锛岃В璇婚伒寰€捣鍘︺€婂ぉ绾€嬩綋绯汇€?
## 涓€閿帴鍏ワ紙MCP锛?
鏀寔 stdio 涓?Streamable HTTP锛屽崗璁崗鍟?`2025-11-25 / 2025-06-18 / 2025-03-26 / 2024-11-05`銆?
```json
{
  "mcpServers": {
    "ziwei-edge": {
      "command": "npx",
      "args": ["-y", "ziwei-edge-mcp@0.3.0"],
      "env": {
        "IS_CLOUD": "false",
        "OLLAMA_BASE_URL": "http://localhost:11434/v1",
        "OLLAMA_MODEL": "qwen2.5:7b",
        "OLLAMA_MODEL_BACKUP": "qwen2.5:3b"
      }
    }
  }
}
```

- npm锛?https://www.npmjs.com/package/ziwei-edge-mcp>
- 瀹樻柟 MCP Registry锛歚io.github.dyzkl/ziwei-edge-mcp`
- 瀹㈡埛绔厤缃煩闃碉細`mcp/config/`锛圕laude Desktop / Cursor / AnythingLLM / AiPy / Dify 璇存槑锛?
## 瀹夎 Agent Skill

```bash
npx -y skills add dyzkl/ziwei-edge-mcp
```

鏍圭洰褰?`SKILL.md` 涓?`skills/ziwei-doushu/` 鍧囩鍚?Agent Skills 瑙勮寖锛屽寘鍚Е鍙戣瘝銆? 姝ュ伐浣滄祦銆? 鏉＄‖绾︽潫锛堥槻骞昏 / 鍥涘寲鍒嗗眰 / 闅愮鎵胯锛変笌鍏嶈矗澹版槑銆?
## DeepSeek Harness (DSH) 鍘熺敓鎻掍欢

```bash
dsh plugin --profile web add "@dyzkl/edge-mcp-dsh"
```

闆跺瓙杩涚▼銆侀浂绔彛锛岀洿鎺ュ悜 `ctx.tools` 娉ㄥ叆 6 涓師鐢熷伐鍏峰苟娉ㄥ唽 Skill锛涜 `mcp/dsh/`銆?
## 鑳藉姏

| 宸ュ叿 | 鐢ㄩ€?|
|---|---|
| `cast_chart` | 鎺掔洏锛涙敮鎸?`clockHour` + `city`/`longitude` 鑷姩鎹㈢畻鐪熷お闃虫椂锛堢粡搴﹀樊 + NOAA/Meeus 鍧囨椂宸級銆佹棭/鏅氬瓙鏃跺彛寰勩€?986鈥?991 涓浗澶忎护鏃堕璀︼紝杩斿洖 `timeMeta`锛涘吋瀹规棫 `hour` 鍙傛暟 |
| `chart_brief` | 绾?1KB 鍛界洏閫熻 |
| `detect_patterns` | 鏍煎眬璇嗗埆涓庡悎鎴愬畾鎬?|
| `privacy_report` | 绔晶闅愮鐜鑷 |
| `list_providers` | 鍒楀嚭鍙敤妯″瀷 |
| `interpret` | 闃插够瑙夊畧闂ㄨВ璇伙紝`privacy=true` 浠呰蛋鏈満 Ollama |

鍙︽湁 3 濂?prompts 涓?3 浠?resources銆?
## 鏈粨搴撲笌涓婃父婧愮爜鐨勫叧绯?
`mcp/core.ts`銆乣mcp/time.ts`銆乣mcp/dsh-plugin.ts` 涓哄閲忔簮鐮侊紝鏋勫缓鏃堕渶鏀惧湪涓婃父 `ziwei-doushu` 妫€鍑虹洰褰曚腑锛堜緷璧?`lib/ziwei/*`锛夈€傛櫘閫氫娇鐢ㄨ€呮棤闇€鏋勫缓锛岀洿鎺ョ敤宸插彂甯冪殑 npm 鍖呮垨 DSH 鎻掍欢鍗冲彲銆?
## 鍏嶈矗澹版槑

鍛界悊鍐呭灞炰紶缁熸枃鍖栧弬鑰冿紝涓嶆瀯鎴愬尰鐤椼€佹姇璧勩€佹硶寰嬪缓璁€?