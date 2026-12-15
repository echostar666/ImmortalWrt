# GL.iNet GL-MT3600BE (Beryl 7) ImmortalWrt 云编译固件仓库

本仓库用于通过 **GitHub Actions** 云端自动编译适用于 **GL.iNet GL-MT3600BE (MT7987A + MT7990 Wi-Fi 7)** 的 **ImmortalWrt (`master` / Linux 6.18)** 完整刷机固件。

## 核心特性

1. **完整硬件加速（有线 2.5G PPE + 无线 Wi-Fi 7 WED 3.1）**
   - **内核 6.18 补丁 (`patches/kernel-6.18/`)**：MT7987 **WED 3.1** 支持（`947`–`963`）、PPE MIB Cache 修复（`981`）、硬件卸载流保留 DSCP/ECN（`985`）以及 **MT7987 HQoS QDMA V3 硬件队列控制**（`988`）。
   - **`mt76` 补丁 (`patches/mt76/`)**：MT7987 WED 3.1 数据通路（`800`–`812`，含 4096 WED Token + 固件 RED + WED A-MSDU 防卡顿）、Host TXWI 修复（`901`）与 VHT Beamformee STS=2 修复（`905`）。
   - **开机默认启用**：预置 `options mt7996e wed_enable=Y` 及 Firewall4 硬件流卸载（`flow_offloading=1`, `flow_offloading_hw=1`）。
2. **MT7987A 原生硬件 QoS（PPE + QDMA V3，方案 A）**
   - 基于 ImmortalWrt 6.18 `FLOW_ACTION_PRIORITY` 透传，在 `nftables` `mangle` 钩子中分类打标，直接将硬件卸载流绑定至 MT7987 专属 QDMA 硬件队列（**Q4–Q11 用于 WAN 上传调度器 SCH0，Q16–Q23 用于有线 LAN 下载调度器 SCH1**），0% CPU 线速整形，100% 兼容 PPE 与 WED 3.1；
   - 无线侧同步写入 DSCP 联动 Wi-Fi 7 WMM 队列（VO/VI/BE/BK）+ 固件 RED；
   - 支持 4 级优先级队列（实时高优/交互中优/默认/后台限速）+ 最多 4 组按 IP/MAC 的**独立硬件限速队列**，集成在 **系统 → MT3600BE 硬件控制 → 硬件 QoS (HQoS)**。
3. **每台设备实时网络连接数监控**
   - 位于 **系统 → MT3600BE 硬件控制 → 设备连接数监控**，每 3 秒刷新每台局域网终端的 **设备名、IP/MAC、总连接数、TCP/UDP/其他连接数、已进入硬件卸载的 `[OFFLOAD]` 流数、当前流累计流量**，支持搜索、排序与高连接数告警高亮。
4. **机身自带 PWM 风扇温控曲线 & 拨动开关/按键控制**
   - **风扇温控曲线**：DTS 解除内核粗放 `step_wise` 抢占（保留 117°C CPU 降频与 125°C 过热保护），支持 0 RPM 静音停转、CPU + Wi-Fi 双传感器联合测温、5 点线性插值曲线、起转助推与实时 SVG 曲线图。
   - **拨动开关 (`BTN_0`) & 复位按键 (`Reset`)**：支持开关 Wi-Fi、WireGuard 接口、LED 夜间静音、风扇强冷、自定义命令，保留长按重启/恢复出厂安全逻辑。
5. **内置常用官方插件**
   - **主题与基础**：Argon 主题 (`luci-theme-argon`)、中文语言包、Web 终端 (`ttyd`)、定时重启 (`autoreboot`)、释放内存 (`ramfree`)；
   - **网络与组网**：UPnP、WOL 网络唤醒、IP/MAC 绑定 (`arpbind`)、历史流量统计 (`nlbwmon`)、DDNS-Go、SmartDNS、WireGuard、ZeroTier；
   - **USB 3.0 存储共享**：内核态高速共享 (`ksmbd`)、硬盘管理 (`diskman`)，内置 ext4/exFAT/NTFS3/FAT32 驱动。

---

## 刷机后验证命令（SSH）

```sh
# 1. 验证 WED 3.1 与 PPE 硬件加速
cat /sys/module/mt7996e/parameters/wed_enable
cat /sys/kernel/debug/mtk_ppe0/bind 2>/dev/null || cat /sys/kernel/debug/mtk_ppe/bind

# 2. 验证 MT7987 硬件 QoS 队列与 nftables 分类表
cat /sys/kernel/debug/mtk_eth/hqos
nft list table inet mt3600be_hqos

# 3. 查看硬件状态与每台设备实时连接数 JSON
ubus call mt3600be status
ubus call mt3600be clients
```
