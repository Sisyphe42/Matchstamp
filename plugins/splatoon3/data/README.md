# 斯普拉遁 3 数据集

这些文件随[插件](../plugin.json)发布。插件版本标识本次分发的字典快照，档案和插件设置沿用各自的版本号。来源、用途与范围见[素材与数据说明](../ASSETS.md)、[日程来源](../docs/rotations.md)和[导入字段](../docs/import-coverage.md)。第三方数据不随项目代码获得 MIT 授权。

| 文件 | 用途 | 读取位置 |
| --- | --- | --- |
| [byname.json](byname.json) | 称号前后缀 | [名称转换](../model/splatTerms.ts) |
| [gearNames.json](gearNames.json) | 装备别名 | [名称转换](../model/splatTerms.ts) |
| [medalNames.json](medalNames.json) | 表彰名称 | [表彰](../model/medals.ts) |
| [weaponNames.json](weaponNames.json) | 武器别名和组合索引 | [配套武器](../model/weaponKits.ts) |
| [events.json](events.json) | 活动规则和名称映射 | [排班](../rotations/schedule.ts) |
| [coopRotations.json](coopRotations.json) | 历史打工轮换 | [轮换匹配](../model/coopRotation.ts) |

更新时保留旧别名和未知值的回退路径，核对来源及适用日期，用历史样本验证同一条记录仍能识别。数据文件不得反向引用显示组件、宿主、构建工具或其他插件。
