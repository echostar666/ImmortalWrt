'use strict';
'require view';
'require rpc';
'require poll';

var callClients = rpc.declare({
	object: 'mt3600be',
	method: 'clients',
	expect: {}
});

function fmtBytes(b) {
	if (!b || b <= 0) return '--';
	var units = ['B', 'KB', 'MB', 'GB', 'TB'];
	var i = 0;
	while (b >= 1024 && i < units.length - 1) {
		b /= 1024;
		i++;
	}
	return (i === 0 ? b : b.toFixed(1)) + ' ' + units[i];
}

return view.extend({
	load: function() {
		return callClients();
	},

	render: function(initialData) {
		var paused = false;
		var filterText = '';
		var sortKey = 'total';
		var sortDesc = true;
		var latestData = initialData || {};

		var summaryBox = E('div', {
			'id': 'mt3600be-ct-summary',
			'style': 'display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:14px;'
		});

		var searchInput = E('input', {
			'type': 'text',
			'class': 'cbi-input-text',
			'placeholder': '搜索设备名 / IP / MAC...',
			'style': 'max-width:260px;'
		});
		searchInput.addEventListener('input', function(ev) {
			filterText = (ev.target.value || '').trim().toLowerCase();
			renderTable(latestData);
		});

		var sortSelect = E('select', { 'class': 'cbi-input-select', 'style': 'width:auto;' }, [
			E('option', { 'value': 'total' }, '按总连接数排序'),
			E('option', { 'value': 'offload' }, '按硬件卸载流排序'),
			E('option', { 'value': 'tcp' }, '按 TCP 连接数排序'),
			E('option', { 'value': 'udp' }, '按 UDP 连接数排序'),
			E('option', { 'value': 'ip' }, '按 IP 地址排序')
		]);
		sortSelect.addEventListener('change', function(ev) {
			sortKey = ev.target.value;
			sortDesc = (sortKey !== 'ip');
			renderTable(latestData);
		});

		var pauseBtn = E('button', { 'class': 'btn cbi-button cbi-button-action' }, '暂停刷新');
		pauseBtn.addEventListener('click', function() {
			paused = !paused;
			pauseBtn.textContent = paused ? '恢复刷新' : '暂停刷新';
		});

		var toolbar = E('div', {
			'style': 'display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:12px;'
		}, [ searchInput, sortSelect, pauseBtn ]);

		var tableWrap = E('div', { 'id': 'mt3600be-clients-table' });

		function makeCard(label, value, sub, accent) {
			return E('div', {
				'style': 'padding:10px 12px;border:1px solid rgba(128,128,128,0.25);border-left:4px solid ' + accent + ';border-radius:6px;'
			}, [
				E('div', { 'style': 'font-size:12px;opacity:0.75;' }, label),
				E('div', { 'style': 'font-size:18px;font-weight:600;margin-top:2px;' }, value),
				sub ? E('div', { 'style': 'font-size:11px;opacity:0.7;margin-top:2px;' }, sub) : ''
			]);
		}

		function ipToNum(ip) {
			var p = (ip || '').split('.');
			if (p.length !== 4) return 0;
			return (((+p[0]) * 256 + (+p[1])) * 256 + (+p[2])) * 256 + (+p[3]);
		}

		function renderTable(data) {
			latestData = data || {};
			var clients = Array.isArray(latestData.clients) ? latestData.clients.slice() : [];
			var ctCount = latestData.ct_count || 0;
			var ctMax = latestData.ct_max || 1;
			var ctOffload = latestData.ct_offload || 0;
			var activeClients = clients.filter(function(c) { return (c.total || 0) > 0; }).length;
			var pctUsed = Math.min(100, Math.round(ctCount * 100 / Math.max(1, ctMax)));
			var pctOff = ctCount > 0 ? Math.round(ctOffload * 100 / ctCount) : 0;

			summaryBox.innerHTML = '';
			summaryBox.appendChild(makeCard('全路由活跃连接数', ctCount + ' / ' + ctMax,
				'连接表占用率: ' + pctUsed + '%', pctUsed > 80 ? '#ef4444' : '#2563eb'));
			summaryBox.appendChild(makeCard('在线 / 活跃设备', activeClients + ' / ' + clients.length,
				'有活跃连接的局域网终端', '#0891b2'));
			summaryBox.appendChild(makeCard('硬件卸载流 ([OFFLOAD])', String(ctOffload),
				'占总活跃连接约 ' + pctOff + '% (PPE + WED 3.1)', '#16a34a'));

			if (filterText) {
				clients = clients.filter(function(c) {
					return (c.hostname || '').toLowerCase().indexOf(filterText) >= 0 ||
						(c.ip || '').toLowerCase().indexOf(filterText) >= 0 ||
						(c.mac || '').toLowerCase().indexOf(filterText) >= 0;
				});
			}

			clients.sort(function(a, b) {
				if (sortKey === 'ip')
					return ipToNum(a.ip) - ipToNum(b.ip);
				var diff = (b[sortKey] || 0) - (a[sortKey] || 0);
				return sortDesc ? diff : -diff;
			});

			var maxConn = 1;
			clients.forEach(function(c) {
				if ((c.total || 0) > maxConn) maxConn = c.total;
			});

			var rows = [
				E('tr', { 'class': 'tr table-titles' }, [
					E('th', { 'class': 'th' }, '设备名称'),
					E('th', { 'class': 'th' }, 'IP / MAC 地址'),
					E('th', { 'class': 'th' }, '总连接数'),
					E('th', { 'class': 'th' }, 'TCP / UDP / 其他'),
					E('th', { 'class': 'th' }, '硬件卸载流'),
					E('th', { 'class': 'th' }, '当前流累计流量')
				])
			];

			if (clients.length === 0) {
				rows.push(E('tr', { 'class': 'tr placeholder' }, [
					E('td', { 'class': 'td', 'colspan': '6' }, '暂无匹配的局域网设备')
				]));
			} else {
				clients.forEach(function(c) {
					var tot = c.total || 0;
					var barW = Math.max(tot > 0 ? 4 : 0, Math.round(tot * 100 / maxConn));
					var barColor = tot >= 1500 ? '#ef4444' : (tot >= 500 ? '#d97706' : '#2563eb');
					var off = c.offload || 0;

					rows.push(E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td' }, E('strong', {}, c.hostname || '(未知设备)')),
						E('td', { 'class': 'td' }, [
							E('div', {}, c.ip || '--'),
							E('div', { 'style': 'font-size:11px;opacity:0.7;font-family:monospace;' }, c.mac || '--')
						]),
						E('td', { 'class': 'td', 'style': 'min-width:130px;' }, [
							E('div', { 'style': 'font-weight:700;color:' + (tot >= 500 ? barColor : 'inherit') + ';' }, String(tot)),
							E('div', { 'style': 'height:6px;background:rgba(128,128,128,0.2);border-radius:3px;overflow:hidden;margin-top:3px;' }, [
								E('div', { 'style': 'height:100%;width:' + barW + '%;background:' + barColor + ';' })
							])
						]),
						E('td', { 'class': 'td' }, (c.tcp || 0) + ' / ' + (c.udp || 0) + ' / ' + (c.other || 0)),
						E('td', { 'class': 'td' }, E('span', {
							'style': 'font-weight:600;color:' + (off > 0 ? '#16a34a' : 'inherit') + ';'
						}, String(off))),
						E('td', { 'class': 'td', 'style': 'font-size:12px;' },
							'↑ ' + fmtBytes(c.tx_bytes) + '  ↓ ' + fmtBytes(c.rx_bytes))
					]));
				});
			}

			tableWrap.innerHTML = '';
			tableWrap.appendChild(E('table', { 'class': 'table' }, rows));
		}

		renderTable(latestData);

		poll.add(function() {
			if (paused) return Promise.resolve();
			return callClients().then(renderTable);
		}, 3);

		return E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, '每台设备实时网络连接数监控'),
			E('div', { 'class': 'cbi-map-descr' },
				'实时统计局域网内每台终端的活跃网络连接数（含 TCP/UDP 细分与已进入 MT7987 PPE/WED 硬件加速的 [OFFLOAD] 流数），每 3 秒自动刷新，方便快速定位 BT/P2P 或异常高连接数设备。'),
			E('div', { 'class': 'cbi-section' }, [
				summaryBox,
				toolbar,
				tableWrap
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
