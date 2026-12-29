# 斯普拉遁 3 轮换

## 数据与缓存

- Matchstamp 免费提供轮换查询。排班来自 Splatoon3.ink，只取排班文件。未知活动保留来源名称，已收录的活动按标识查简体中文名。场地、武器和头目优先使用内置词表与图片，不请求返回的图片、用户图标或外链。
- 所有时段包含起点、不含终点。活动比赛逐段读取，段间不连续。祭典开放与挑战按模式分别读取，三色夺宝按来源给出的中间发表时间到结束时间显示，场地可以是一张或多张。打工的头目只采用班次公布的字段，忽略预测。绿色问号和金色问号可能同名，结合配发标识与已有图标识别区分，排班不使用个人逐波武器反推。
- 浏览器按站点保存最近一次通过校验的排班、读取时间和重试状态。同一站点的档案共用，不进入档案备份，清除网站数据时删除。存储不可写时只保留在内存。每次成功后至少间隔一小时，合并并发读取，支持 Web Locks 时跨标签页互斥。网络故障和超时从一分钟起加倍退避，上限一小时。限流和格式异常至少等一小时，收到更长的 Retry-After 时继续等待。
- 响应需符合 JSON 类型和大小限制。空结果、结构异常、时间无效、整组已知有效时段丢失等情况保留旧缓存。过期内容只作查阅，不标为正在进行。没有独立且明确允许使用的备用源时，使用最近一次有效排班，避免把过期镜像或历史战绩当成新排班。

## 参考

- [Splatoon3.ink Data Access](https://github.com/misenhower/splatoon3.ink/wiki/Data-Access) 说明免费使用、署名、请求标识和每小时更新的要求，因此使用匿名读取和一小时缓存。
- [Splatoon3.ink Schedules](https://splatoon3.ink/data/schedules.json) 用于核实字段和跨域响应。一次请求包含对战、活动、祭典和三类打工，因此无需分别轮询。
- [Splatoon3.ink 排班分组](https://github.com/misenhower/splatoon3.ink/blob/main/src/stores/schedules.mjs) 用于核实蛮颓、祭典的模式键、活动时段和金色问号标识，避免按数组位置或名称猜测。
- [Splatoon3.ink 祭典时段](https://github.com/misenhower/splatoon3.ink/blob/main/src/stores/splatfests.mjs) 用于核对三色夺宝的起止时间和两种场地结构。
- [Splatoon3.ink 简体中文词表](https://splatoon3.ink/data/locale/zh-CN.json) 用于核对头目、武器、场地和[活动名称](../src/rotations/events.json)，内置活动名以免额外请求语言包。
- [Leanny/splat3 简体中文游戏语言文件](https://github.com/Leanny/splat3/blob/b669d55e0eef1f1a7f18cb7468c636ed7746c189/data/language/CNzh.json) 用于核实比赛和规则全名，因此轮换显示「占地对战」「真格鱼虎对战」「三色夺宝对战」等游戏用语，历史匹配沿用原有标识。
- [Splatcord.ink API](https://splatcord.ink/info/api) 明示轮换接口尚不稳定，且使用同一上游，无法提供独立容灾，因此不作为备用请求目标。
