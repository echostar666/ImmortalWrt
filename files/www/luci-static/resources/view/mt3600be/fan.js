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

function fmtTemp(mc) {
	if (typeof mc !== 'number' || mc < 0)
		return '--';
	return (mc / 1000).toFixed(1) + ' °C';
}

function buildCurveSvg(points, curTempC, curPct) {
	var W = 520, H = 190, padL = 44, padR = 18, padT = 16, padB = 30;
	var plotW = W - padL - padR;
	var plotH = H - padT - padB;
	var minT = 30, maxT = 100;

	function sx(t) {
		var c = Math.max(minT, Math.min(maxT, t));
		return padL + (c - minT) / (maxT - minT) * plotW;
	}
	function sy(p) {
		var c = Math.max(0, Math.min(100, p));
		return padT + (1 - c / 100) * plotH;
	}

	var polyPts = [];
	polyPts.push(sx(minT).toFixed(1) + ',' + sy(points[0].p).toFixed(1));
	for (var i = 0; i < points.length; i++) {
		polyPts.push(sx(points[i].t).toFixed(1) + ',' + sy(points[i].p).toFixed(1));
	}
	polyPts.push(sx(maxT).toFixed(1) + ',' + sy(points[points.length - 1].p).toFixed(1));

	var areaPts = sx(minT).toFixed(1) + ',' + sy(0).toFixed(1) + ' ' +
		polyPts.join(' ') + ' ' +
		sx(maxT).toFixed(1) + ',' + sy(0).toFixed(1);

	var grid = '';
	[0, 25, 50, 75, 100].forEach(function(p) {
		var y = sy(p).toFixed(1);
		grid += '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="rgba(128,128,128,0.22)" stroke-dasharray="3,3"/>';
		grid += '<text x="' + (padL - 6) + '" y="' + (parseFloat(y) + 4) + '" text-anchor="end" font-size="11" fill="currentColor" opacity="0.7">' + p + '%</text>';
	});
	[30, 40, 50, 60, 70, 80, 90, 100].forEach(function(t) {
		var x = sx(t).toFixed(1);
		grid += '<line x1="' + x + '" y1="' + padT + '" x2="' + x + '" y2="' + (H - padB) + '" stroke="rgba(128,128,128,0.18)" stroke-dasharray="3,3"/>';
		grid += '<text x="' + x + '" y="' + (H - 10) + '" text-anchor="middle" font-size="11" fill="currentColor" opacity="0.7">' + t + '°C</text>';
	});

	var dots = '';
	points.forEach(function(pt, idx) {
		var cx = sx(pt.t).toFixed(1), cy = sy(pt.p).toFixed(1);
		dots += '<circle cx="' + cx + '" cy="' + cy + '" r="4" fill="#2563eb" stroke="#ffffff" stroke-width="1.5">' +
			'<title>节点 ' + (idx + 1) + ': ' + pt.t + '°C → ' + pt.p + '%</title></circle>';
	});

	var liveDot = '';
	if (typeof curTempC === 'number' && curTempC > 0) {
		var lx = sx(curTempC).toFixed(1), ly = sy(curPct || 0).toFixed(1);
		liveDot = '<circle cx="' + lx + '" cy="' + ly + '" r="6" fill="#ef4444" stroke="#ffffff" stroke-width="2">' +
			'<title>当前: ' + curTempC.toFixed(1) + '°C / ' + (curPct || 0) + '%</title></circle>';
	}

	return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;max-width:560px;height:auto;display:block;">' +
		grid +
		'<polygon points="' + areaPts + '" fill="rgba(37,99,235,0.12)"/>' +
		'<polyline points="' + polyPts.join(' ') + '" fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linejoin="round"/>' +
		dots + liveDot +
		'</svg>';
}

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('fancontrol'),
			callStatus()
		]);
	},

	render: function(data) {
		var status = data[1] || {};
		var m, s, o;

		var statusBox = E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, '实时硬件状态'),
			E('div', {
				'id': 'mt3600be-live-cards',
				'style': 'display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:14px;'
			}),
			E('div', { 'id': 'mt3600be-curve-graph', 'style': 'margin-top:8px;' })
		]);

		function getCurvePoints() {
			var pts = [];
			for (var i = 1; i <= 5; i++) {
				var t = parseInt(uci.get('fancontrol', 'main', 'curve_t' + i) || 50, 10);
				var p = parseInt(uci.get('fancontrol', 'main', 'curve_p' + i) || 0, 10);
				pts.push({ t: isNaN(t) ? 50 : t, p: isNaN(p) ? 0 : p });
			}
			pts.sort(function(a, b) { return a.t - b.t; });
			return pts;
		}

		function makeCard(label, value, sub, accent) {
			return E('div', {
				'style': 'padding:10px 12px;border:1px solid rgba(128,128,128,0.25);border-left:4px solid ' + accent + ';border-radius:6px;'
			}, [
				E('div', { 'style': 'font-size:12px;opacity:0.75;' }, label),
				E('div', { 'style': 'font-size:18px;font-weight:600;margin-top:2px;' }, value),
				sub ? E('div', { 'style': 'font-size:11px;opacity:0.7;margin-top:2px;' }, sub) : ''
			]);
		}

		function updateLive(st) {
			var cards = document.getElementById('mt3600be-live-cards');
			var graph = document.getElementById('mt3600be-curve-graph');
			if (!cards || !graph) return;

			var cpuC = (st.cpu_temp_mc || 0) / 1000;
			var wifiC = (typeof st.wifi_temp_mc === 'number' && st.wifi_temp_mc >= 0) ? (st.wifi_temp_mc / 1000) : -1;
			var effC = wifiC > cpuC ? wifiC : cpuC;

			var wedText = st.wed_active ? 'WED 3.1 已激活' : (st.wed_enabled ? '已启用 (待流量)' : '未启用');
			var wedColor = st.wed_active ? '#16a34a' : '#d97706';
			var hwSub = '防火墙硬件卸载: ' + (st.hw_offload_cfg ? '开' : '关') + ' | PPE 绑定流: ' + (st.ppe_entries || 0);

			cards.innerHTML = '';
			cards.appendChild(makeCard('CPU 温度 (MT7987A)', fmtTemp(st.cpu_temp_mc), '117°C 内核降频 / 125°C 保护', '#2563eb'));
			cards.appendChild(makeCard('Wi-Fi 温度 (MT7990)', fmtTemp(st.wifi_temp_mc), '双频 Wi-Fi 7 芯片', '#7c3aed'));
			cards.appendChild(makeCard('风扇转速', (st.fan_rpm || 0) + ' RPM', 'PWM: ' + (st.fan_percent || 0) + '% (' + (st.fan_pwm || 0) + '/255)' + (st.fan_turbo ? ' [强冷]' : ''), '#0891b2'));
			cards.appendChild(makeCard('硬件加速 (PPE + WED)', wedText, hwSub, wedColor));

			graph.innerHTML = '<div style="font-size:12px;opacity:0.75;margin-bottom:4px;">当前温度-转速曲线预览（蓝点为设定节点，红点为当前工况）</div>' +
				buildCurveSvg(getCurvePoints(), effC, st.fan_percent || 0);
		}

		m = new form.Map('fancontrol', 'GL-MT3600BE PWM 风扇温控曲线',
			'精细控制机身自带 3.3V PWM 风扇，支持 0 RPM 完全停转静音、CPU 与 Wi-Fi 双传感器联合测温、5 点线性插值曲线及起转助推。内核 117°C CPU 降频与 125°C 过热保护始终保持生效。');

		s = m.section(form.NamedSection, 'main', 'fancontrol', '基本温控策略');
		s.addremove = false;

		o = s.option(form.Flag, 'enabled', '启用 PWM 风扇自动控制');
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.ListValue, 'mode', '调速模式');
		o.value('auto', '自动温控曲线 (推荐)');
		o.value('manual', '手动固定转速');
		o.default = 'auto';

		o = s.option(form.Value, 'manual_percent', '手动转速占空比 (%)', '0 表示完全停转静音，100 表示满速。');
		o.datatype = 'range(0,100)';
		o.default = '50';
		o.depends('mode', 'manual');

		o = s.option(form.ListValue, 'sensor', '测温传感器来源');
		o.value('max', 'CPU 与 Wi-Fi 取最高值 (推荐)');
		o.value('cpu', '仅 CPU (MT7987A LVTS)');
		o.value('wifi', '仅 Wi-Fi (MT7990)');
		o.default = 'max';

		o = s.option(form.Value, 'interval', '测温轮询间隔 (秒)');
		o.datatype = 'range(1,30)';
		o.default = '3';

		o = s.option(form.Value, 'hysteresis', '停转回差温度 (°C)', '防止温度在起停阈值附近波动时风扇反复启停。');
		o.datatype = 'range(0,15)';
		o.default = '3';
		o.depends('mode', 'auto');

		o = s.option(form.Value, 'kickstart_percent', '起转助推占空比 (%)', '风扇从 0 RPM 启动时短时提高 PWM，确保 3.3V 风扇顺利起转。');
		o.datatype = 'range(0,100)';
		o.default = '40';

		o = s.option(form.Value, 'kickstart_sec', '起转助推时长 (秒)');
		o.datatype = 'range(0,5)';
		o.default = '2';

		o = s.option(form.Value, 'failsafe_temp', '高温应急满速阈值 (°C)', '任意模式下温度达到此阈值均强制 100% 满速散热。');
		o.datatype = 'range(75,110)';
		o.default = '95';

		s = m.section(form.NamedSection, 'main', 'fancontrol', '5 点温控曲线配置 (自动模式线性插值)');
		s.addremove = false;

		var labels = [
			['节点 1 (停转 / 启转点)', '48', '0'],
			['节点 2 (低噪巡航点)', '55', '30'],
			['节点 3 (中速均衡点)', '65', '55'],
			['节点 4 (高负载散热点)', '75', '80'],
			['节点 5 (满速强冷点)', '85', '100']
		];

		for (var i = 1; i <= 5; i++) {
			o = s.option(form.Value, 'curve_t' + i, labels[i - 1][0] + ' - 温度 (°C)');
			o.datatype = 'range(30,105)';
			o.default = labels[i - 1][1];

			o = s.option(form.Value, 'curve_p' + i, labels[i - 1][0] + ' - PWM 占空比 (%)');
			o.datatype = 'range(0,100)';
			o.default = labels[i - 1][2];
		}

		return m.render().then(function(mapEl) {
			var container = E('div', {}, [ statusBox, mapEl ]);
			setTimeout(function() { updateLive(status); }, 0);
			poll.add(function() {
				return callStatus().then(updateLive);
			}, 3);
			return container;
		});
	}
});
