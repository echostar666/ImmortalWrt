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
			uci.load('hwbutton'),
			callStatus()
		]);
	},

	render: function(data) {
		var status = data[1] || {};
		var m, s, o;

		var badge = E('div', {
			'class': 'cbi-section',
			'style': 'display:flex;align-items:center;gap:12px;padding:12px 14px;'
		}, [
			E('strong', {}, '当前侧面拨动开关 (BTN_0 / GPIO 3) 物理位置：'),
			E('span', {
				'id': 'mt3600be-sw-badge',
				'style': 'padding:3px 10px;border-radius:12px;font-weight:600;color:#fff;background:#64748b;'
			}, '检测中...')
		]);

		function updateSwitch(st) {
			var el = document.getElementById('mt3600be-sw-badge');
			if (!el) return;
			if (st.switch_state === 'on') {
				el.textContent = '开启位置 (ON / HIGH)';
				el.style.background = '#16a34a';
			} else if (st.switch_state === 'off') {
				el.textContent = '关闭位置 (OFF / LOW)';
				el.style.background = '#475569';
			} else {
				el.textContent = '未知 (拨动一次后刷新)';
				el.style.background = '#d97706';
			}
		}

		m = new form.Map('hwbutton', 'GL-MT3600BE 拨动开关与按键控制',
			'配置机身侧面实体拨动开关 (mode / BTN_0) 及复位按键 (reset) 的快捷动作。复位按键保留 OpenWrt 标准安全逻辑：长按 2~4 秒重启，长按 ≥5 秒恢复出厂设置。');

		s = m.section(form.NamedSection, 'mode', 'switch', '侧面拨动开关 (BTN_0)');
		s.addremove = false;

		o = s.option(form.Flag, 'enabled', '启用拨动开关控制');
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.ListValue, 'action', '拨动开关功能');
		o.value('wifi', '开关 Wi-Fi 无线网络');
		o.value('wireguard', '开关 WireGuard / 指定网络接口');
		o.value('led', 'LED 指示灯夜间静音模式');
		o.value('fan_turbo', '风扇 100% 强冷模式切换');
		o.value('custom', '执行自定义 Shell 命令');
		o.value('none', '禁用（仅记录状态）');
		o.default = 'wifi';

		o = s.option(form.Value, 'wg_interface', '目标网络接口名', '例如 wg0（需已在网络接口中创建）。');
		o.default = 'wg0';
		o.depends('action', 'wireguard');

		o = s.option(form.Value, 'on_cmd', '拨至开启 (ON) 时执行的命令');
		o.placeholder = '例如: /etc/init.d/passwall start';
		o.depends('action', 'custom');

		o = s.option(form.Value, 'off_cmd', '拨至关闭 (OFF) 时执行的命令');
		o.placeholder = '例如: /etc/init.d/passwall stop';
		o.depends('action', 'custom');

		o = s.option(form.Flag, 'invert', '翻转开关逻辑方向', '交换左/右拨动对应的开启与关闭动作。');
		o.default = '0';

		o = s.option(form.Flag, 'sync_on_boot', '开机时同步拨动开关状态', '路由器重启后自动按照当前实体开关位置执行对应动作。');
		o.default = '0';

		o = s.option(form.Flag, 'led_feedback', '切换时 LED 闪烁反馈', '拨动开关触发动作时闪烁机身状态灯提示。');
		o.default = '1';

		s = m.section(form.NamedSection, 'reset', 'button', '复位按键 (Reset) 短按功能');
		s.addremove = false;

		o = s.option(form.ListValue, 'short_action', '短按 (<2 秒) 动作', '长按 2~4 秒重启、长按 ≥5 秒恢复出厂设置始终保留。');
		o.value('none', '无动作 (防止误触，推荐)');
		o.value('wifi_toggle', '切换 Wi-Fi 开关');
		o.value('led_toggle', '切换 LED 夜间静音模式');
		o.value('fan_turbo_toggle', '切换风扇强冷模式');
		o.value('reboot', '立即重启路由器');
		o.value('custom', '执行自定义 Shell 命令');
		o.default = 'none';

		o = s.option(form.Value, 'short_cmd', '短按自定义命令');
		o.placeholder = '例如: logger -t hwbutton "short press"';
		o.depends('short_action', 'custom');

		o = s.option(form.Flag, 'led_feedback', '短按时 LED 闪烁反馈');
		o.default = '1';

		return m.render().then(function(mapEl) {
			var container = E('div', {}, [ badge, mapEl ]);
			setTimeout(function() { updateSwitch(status); }, 0);
			poll.add(function() {
				return callStatus().then(updateSwitch);
			}, 3);
			return container;
		});
	}
});
