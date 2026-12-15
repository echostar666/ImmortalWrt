'use strict';
'require view';
'require form';
'require uci';
'require rpc';
'require poll';

var callStatus = rpc.declare({
	object: 'mt3600be',
	method: 'status',
	expect: {}
});

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('hqos'),
			callStatus()
		]);
	},

	render: function(data) {
		var status = data[1] || {};
		var m, s, o;

		var banner = E('div', { 'class': 'cbi-section' }, [
			E('div', {
				'id': 'mt3600be-hqos-cards',
				'style': 'display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;'
			})
		]);

		function makeCard(label, value, sub, accent) {
			return E('div', {
				'style': 'padding:10px 12px;border:1px solid rgba(128,128,128,0.25);border-left:4px solid ' + accent + ';border-radius:6px;'
			}, [
				E('div', { 'style': 'font-size:12px;opacity:0.75;' }, label),
				E('div', { 'style': 'font-size:17px;font-weight:600;margin-top:2px;' }, value),
				sub ? E('div', { 'style': 'font-size:11px;opacity:0.7;margin-top:2px;' }, sub) : ''
			]);
		}

		function updateBanner(st) {
			var box = document.getElementById('mt3600be-hqos-cards');
			if (!box) return;
			box.innerHTML = '';
			box.appendChild(makeCard('MT7987 硬件 QoS', st.hqos_active ? '已激活 (QDMA V3)' : '未启用',
				st.hqos_supported ? '32 条硬件队列 / 0% CPU 线速整形' : '等待内核驱动就绪',
				st.hqos_active ? '#16a34a' : '#64748b'));
			box.appendChild(makeCard('硬件卸载流数 (PPE)', String(st.ppe_entries || 0),
				'WED 3.1: ' + (st.wed_active ? '已激活' : '待流量') + ' | 防火墙卸载: ' + (st.hw_offload_cfg ? '开' : '关'),
				'#2563eb'));
			box.appendChild(makeCard('全路由活跃连接数', (st.ct_count || 0) + ' / ' + (st.ct_max || 0),
				'含 PPE 硬件卸载流与软件流', '#7c3aed'));
		}

		m = new form.Map('hqos', 'MT7987A 硬件 QoS (PPE + QDMA V3)',
			'基于 MT7987A NETSYS v3 硬件 QDMA 队列实现线速流量整形与优先级调度，100% 兼容有线 PPE 硬件加速与无线 WED 3.1（无线侧同步通过 DSCP → WMM 队列与固件 RED 保障游戏/语音优先）。');

		s = m.section(form.NamedSection, 'main', 'hqos', '全局宽带与调度器配置');
		s.addremove = false;

		o = s.option(form.Flag, 'enabled', '启用 MT7987 硬件 QoS');
		o.default = '0';
		o.rmempty = false;

		o = s.option(form.Value, 'wan_up_mbps', '宽带上传带宽 (Mbps)',
			'建议填写实测上传带宽；调度器 SCH0 自动按 95% 封顶，防止光猫上行缓冲膨胀导致游戏跳 Ping。');
		o.datatype = 'range(1,2500)';
		o.default = '100';

		o = s.option(form.Value, 'wan_down_mbps', '宽带下载带宽 (Mbps)',
			'用于有线 LAN 口（SCH1）硬件下载队列限速与保障比例计算。');
		o.datatype = 'range(1,2500)';
		o.default = '1000';

		o = s.option(form.ListValue, 'sch_mode', '硬件队列调度算法');
		o.value('wfq', 'WFQ 加权公平调度 (推荐，按权重分配剩余带宽)');
		o.value('sp', 'SP 严格优先级调度 (高优队列绝对优先)');
		o.default = 'wfq';

		o = s.option(form.Flag, 'mark_dscp', '同步标记 DSCP（联动 Wi-Fi 7 WMM）',
			'开启后，无线客户端同样享受游戏/DNS 优先（VO/VI 队列）与 BT 降级（BK 队列）。');
		o.default = '1';

		o = s.option(form.Flag, 'builtin_realtime', '内置实时高优规则 (队列 1)',
			'自动优先 DNS (53/853)、ICMP Ping、NTP、SSH、STUN/VoIP 及 DSCP EF/CS5 流量。');
		o.default = '1';

		o = s.option(form.Flag, 'builtin_bulk', '内置 BT / P2P 后台降级规则 (队列 4)',
			'自动将 6881-6999 端口与 DSCP CS1 流量归入低优限速队列。');
		o.default = '1';

		s = m.section(form.TableSection, 'queue', '4 级硬件优先级队列参数 (Q4~Q7 上传 / Q16~Q19 有线下载)');
		s.addremove = false;
		s.anonymous = false;

		o = s.option(form.DummyValue, 'name', '队列级别');

		o = s.option(form.Value, 'min_pct', '保障带宽 (%)');
		o.datatype = 'range(0,100)';

		o = s.option(form.Value, 'max_pct', '限速上限 (%)');
		o.datatype = 'range(1,100)';

		o = s.option(form.Value, 'weight', 'WFQ 权重 (1-63)');
		o.datatype = 'range(1,63)';

		o = s.option(form.ListValue, 'dscp', '联动 Wi-Fi DSCP');
		o.value('ef', 'EF (最高语音/游戏)');
		o.value('cs5', 'CS5 (高优实时)');
		o.value('af41', 'AF41 (视频/交互)');
		o.value('cs0', 'CS0 (默认)');
		o.value('cs1', 'CS1 (低优后台)');

		s = m.section(form.GridSection, 'rule', '自定义分类与单设备硬件限速规则',
			'可按内网 IP/MAC/端口指定优先级队列，或选择“独立硬件限速”直接分配专用 QDMA 硬件队列（最多 4 组独立限速）进行 0% CPU 硬限速。');
		s.addremove = true;
		s.anonymous = true;

		o = s.option(form.Flag, 'enabled', '启用');
		o.default = '1';
		o.editable = true;

		o = s.option(form.Value, 'name', '备注');
		o.placeholder = '例如: 游戏主机 / 客厅电视';

		o = s.option(form.Value, 'ip', '源/目标 IP (可选)');
		o.datatype = 'or(ipaddr,cidr)';
		o.placeholder = '192.168.1.50';

		o = s.option(form.Value, 'mac', '设备 MAC (可选)');
		o.datatype = 'macaddr';
		o.placeholder = 'AA:BB:CC:DD:EE:FF';

		o = s.option(form.ListValue, 'proto', '协议');
		o.value('all', '全部');
		o.value('tcp', 'TCP');
		o.value('udp', 'UDP');
		o.default = 'all';

		o = s.option(form.Value, 'ports', '端口 (可选)');
		o.placeholder = '3074, 27015-27030';

		o = s.option(form.ListValue, 'tier', '目标硬件队列');
		o.value('q1', '队列 1 - 实时高优');
		o.value('q2', '队列 2 - 交互中优');
		o.value('q3', '队列 3 - 默认标准');
		o.value('q4', '队列 4 - 后台限速');
		o.value('limit', '独立硬件限速 (专用 QDMA 队列)');
		o.default = 'q1';

		o = s.option(form.Value, 'limit_up_mbps', '独立上传限速 (Mbps)');
		o.datatype = 'range(0,2500)';
		o.default = '20';
		o.depends('tier', 'limit');

		o = s.option(form.Value, 'limit_down_mbps', '独立下载限速 (Mbps)');
		o.datatype = 'range(0,2500)';
		o.default = '100';
		o.depends('tier', 'limit');

		return m.render().then(function(mapEl) {
			var container = E('div', {}, [ banner, mapEl ]);
			setTimeout(function() { updateBanner(status); }, 0);
			poll.add(function() {
				return callStatus().then(updateBanner);
			}, 3);
			return container;
		});
	}
});
