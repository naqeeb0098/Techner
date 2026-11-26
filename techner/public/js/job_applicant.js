frappe.ui.form.on('Job Applicant', {
	onload: function(frm) {
		// Restrict resume_attachment to only accept PDF files
		frm.set_df_property('resume_attachment', 'options', {
			restrictions: {
				allowed_file_types: ['.pdf']
			}
		});
	},

	refresh: function(frm) {
		add_applications_by_email_button(frm);
	}
});

// Same email se aur kitni / kaunsi applications aayi hain: count button par, details popup mein
function add_applications_by_email_button(frm) {
	if (frm.is_new() || !frm.doc.email_id) return;

	const email = frm.doc.email_id;
	frappe.call({
		method: 'techner.techner.custom.job_applicant.get_applications_by_email',
		args: { email: email },
	}).then((r) => {
		// form is beech mein kisi aur record par chala gaya ho to purana button na lagao
		if (frm.doc.email_id !== email) return;

		const applications = r.message || [];
		const label = __('Applications ({0})', [applications.length]);

		if (frm.__applications_button_label) frm.remove_custom_button(frm.__applications_button_label);
		frm.__applications_button_label = label;

		const btn = frm.add_custom_button(label, () => show_applications_dialog(frm, applications));
		btn.addClass(applications.length > 1 ? 'btn-primary' : 'btn-default');
	});
}

const NOT_SET = '__not_set__';

// Internal Status ke rang (popup ke chips, badges aur row border mein)
const INTERNAL_STATUS_COLORS = {
	'New': '#3b82f6',
	'Reviewed': '#06b6d4',
	'To be Interviewed': '#f59e0b',
	'Interviewed': '#8b5cf6',
	'Not Recommended': '#ef4444',
	'Shortlisted': '#22c55e',
	[NOT_SET]: '#94a3b8',
};

function show_applications_dialog(frm, applications) {
	const d = new frappe.ui.Dialog({
		title: __('Applications by this Email'),
		size: 'extra-large',
		fields: [{ fieldtype: 'HTML', fieldname: 'applications_html' }],
	});
	const $wrapper = d.fields_dict.applications_html.$wrapper;

	// name -> { fieldname: new value } for edits not saved yet
	let changes = {};
	let active_filter = 'all';

	const status_options = (frappe.meta.get_docfield('Job Applicant', 'custom_internal_status')?.options || '')
		.split('\n');

	d.set_primary_action(__('Save'), () => save_changes());
	const $save = d.get_primary_btn();

	const refresh_save_button = () => {
		const count = Object.keys(changes).length;
		$save.toggle(count > 0).html(count > 1 ? __('Save {0} Changes', [count]) : __('Save'));
	};

	const render = () => {
		changes = {};
		$wrapper.html(get_applications_html(frm, applications, status_options));
		apply_filter(active_filter);
		// once the dialog is laid out, grow each notes box to show its full text
		setTimeout(() => $wrapper.find('.ja-notes-input').each((_, el) => fit_notes(el)), 0);
		refresh_save_button();
	};

	const apply_filter = (status) => {
		active_filter = $wrapper.find(`.ja-chip[data-status="${status}"]`).length ? status : 'all';
		$wrapper.find('.ja-chip').removeClass('active');
		$wrapper.find(`.ja-chip[data-status="${active_filter}"]`).addClass('active');

		let visible = 0;
		$wrapper.find('.ja-row').each(function() {
			const show = active_filter === 'all' || $(this).attr('data-status') === active_filter;
			$(this).toggle(show);
			if (show) visible++;
		});
		$wrapper.find('.ja-showing').text(__('Showing {0} of {1}', [visible, applications.length]));
	};

	const track_change = ($input) => {
		const $row = $input.closest('.ja-row');
		const name = $row.attr('data-name');
		const fieldname = $input.attr('data-field');
		const original = applications.find((a) => a.name === name)[fieldname] || '';
		const value = $input.val();

		const row_changes = changes[name] || {};
		if (value === original) {
			delete row_changes[fieldname];
		} else {
			row_changes[fieldname] = value;
		}
		if (Object.keys(row_changes).length) {
			changes[name] = row_changes;
		} else {
			delete changes[name];
		}

		if (fieldname === 'custom_internal_status') {
			$input.closest('.ja-status-wrap').css('--c', color_of_status(value || NOT_SET));
		}
		$row.toggleClass('ja-dirty', !!changes[name]);
		refresh_save_button();
	};

	const save_changes = () => {
		const payload = Object.entries(changes).map(([name, values]) => ({ name, ...values }));
		if (!payload.length) return;

		const current_changed = !!changes[frm.doc.name];
		frappe.call({
			method: 'techner.techner.custom.job_applicant.update_applications',
			args: { changes: payload },
			freeze: true,
			freeze_message: __('Saving...'),
			btn: $save,
		}).then((r) => {
			frappe.show_alert({
				message: __('{0} application(s) updated', [(r.message || []).length]),
				indicator: 'green',
			});
			return frappe.call({
				method: 'techner.techner.custom.job_applicant.get_applications_by_email',
				args: { email: frm.doc.email_id },
			});
		}).then((r) => {
			applications = r.message || [];
			render();
			if (current_changed) {
				if (frm.is_dirty()) {
					frappe.show_alert({
						message: __('This record was updated from the popup, reload the form to see it'),
						indicator: 'orange',
					});
				} else {
					frm.reload_doc();
				}
			}
		});
	};

	$wrapper.on('click', '.ja-kw-toggle', function() {
		const $kw = $(this).parent().next('.ja-kw').toggleClass('open');
		$(this).text(`${__('Details')} ${$kw.hasClass('open') ? '▴' : '▾'}`);
	});
	$wrapper.on('click', '.ja-chip', function() {
		apply_filter($(this).attr('data-status'));
	});
	$wrapper.on('change', '.ja-status-select', function() {
		track_change($(this));
	});
	$wrapper.on('input', '.ja-notes-input', function() {
		fit_notes(this);
		track_change($(this));
	});
	$wrapper.on('click', '.ja-open', function() {
		const name = $(this).closest('.ja-row').attr('data-name');
		if (name !== frm.doc.name) {
			window.open(frappe.utils.get_form_link('Job Applicant', name), '_blank');
		}
	});

	render();
	d.show();
}

function color_of_status(status) {
	return INTERNAL_STATUS_COLORS[status] || INTERNAL_STATUS_COLORS[NOT_SET];
}

// CV Match levels (server se `cv_match.level` aata hai)
const CV_MATCH_LEVELS = {
	exact: { color: '#16a34a', icon: 'check', title: __('Exact Match') },
	high: { color: '#22c55e', icon: 'check', title: __('High Match') },
	good: { color: '#3b82f6', icon: 'check', title: __('Good Match') },
	partial: { color: '#f59e0b', text: '~', title: __('Partial Match') },
	different: { color: '#8b5cf6', text: '≠', title: __('Significantly different') },
	baseline: { color: '#6366f1', icon: 'star', title: __('First Application (Reference CV)') },
	none: { color: '#94a3b8', text: '–', title: __('CV text not available') },
};

// grow a notes box to fit its text (CSS max-height caps it, then it scrolls)
function fit_notes(el) {
	el.style.height = 'auto';
	el.style.height = `${el.scrollHeight + 2}px`;
}

const CV_MATCH_LEGEND = [
	['high', __('≥ 90% High')],
	['good', __('80–89% Good')],
	['partial', __('70–79% Partial')],
	['different', __('< 70% Different')],
];

// CV vs Job Opening requirement keywords (server se `job_match.level` aata hai)
const JOB_MATCH_LEVELS = {
	strong: { color: '#16a34a', icon: 'check', title: __('Strong') },
	good: { color: '#3b82f6', icon: 'check', title: __('Good') },
	partial: { color: '#f59e0b', text: '~', title: __('Partial') },
	low: { color: '#ef4444', text: '!', title: __('Low') },
	no_cv: { color: '#94a3b8', text: '–', title: __('No CV text') },
	no_opening: { color: '#94a3b8', text: '–', title: __('No Job Opening') },
};

const JOB_MATCH_LEGEND = [
	['strong', __('≥ 45% Strong')],
	['good', __('30–44% Good')],
	['partial', __('20–29% Partial')],
	['low', __('< 20% Low')],
];

function match_pill(config, value, label) {
	const esc = frappe.utils.escape_html;
	return `
		<span class="ja-pill" style="--c: ${config.color}" title="${esc(config.title)}">
			<span class="ja-pill-icon">${config.icon ? frappe.utils.icon(config.icon, 'xs') : esc(config.text)}</span>
			${value ? `<b>${esc(value)}</b>` : ''}<span>${esc(label)}</span>
		</span>`;
}

function get_cv_match_html(match) {
	const level = CV_MATCH_LEVELS[match?.level] ? match.level : 'none';
	const config = CV_MATCH_LEVELS[level];
	if (level === 'baseline') return match_pill(config, '', __('Baseline'));
	if (level === 'none') return match_pill(config, '', __('No CV'));
	return match_pill(config, `${match.percent}%`, config.title.replace(/ Match$/, ''));
}

function get_job_match_html(match) {
	const esc = frappe.utils.escape_html;
	const level = JOB_MATCH_LEVELS[match?.level] ? match.level : 'no_cv';
	const config = JOB_MATCH_LEVELS[level];
	const has_percent = match?.percent !== undefined && match?.percent !== null;
	if (!has_percent) return match_pill(config, '', config.title);

	const tags = (terms, cls) => (terms || []).map((t) => `<span class="ja-kw-tag ${cls}">${esc(t)}</span>`).join('');
	return `
		${match_pill(config, `${match.percent}%`, config.title)}
		<div class="ja-pill-sub">
			${__('{0}/{1} keywords', [match.matched_count, match.total_count])} ·
			<a class="ja-kw-toggle">${__('Details')} ▾</a>
		</div>
		<div class="ja-kw">
			${match.matched?.length ? `<div class="ja-kw-group"><b>${__('Found in CV')}</b>${tags(match.matched, 'found')}</div>` : ''}
			${match.missing?.length ? `<div class="ja-kw-group"><b>${__('Missing')}</b>${tags(match.missing, 'missing')}</div>` : ''}
		</div>`;
}

function get_applications_html(frm, applications, status_options) {
	const esc = frappe.utils.escape_html;
	const status_of = (d) => d.custom_internal_status || NOT_SET;
	const label_of = (status) => (status === NOT_SET ? __('Not Set') : __(status));

	// statuses in their Select order, only the ones present, "Not Set" last
	const counts = {};
	applications.forEach((d) => (counts[status_of(d)] = (counts[status_of(d)] || 0) + 1));
	const statuses = [
		...Object.keys(INTERNAL_STATUS_COLORS).filter((s) => s !== NOT_SET && counts[s]),
		...Object.keys(counts).filter((s) => !(s in INTERNAL_STATUS_COLORS)),
		...(counts[NOT_SET] ? [NOT_SET] : []),
	];

	const chip = (status, count) => {
		const color = status === 'all' ? 'var(--primary-color)' : color_of_status(status);
		return `
			<button type="button" class="ja-chip" data-status="${esc(status)}" style="--c: ${color}">
				${status === 'all' ? '' : '<span class="ja-dot"></span>'}
				${status === 'all' ? __('All') : esc(label_of(status))}
				<span class="ja-chip-count">${count}</span>
			</button>`;
	};

	const baseline = applications.find((d) => d.name === applications[0]?.cv_baseline);
	const baseline_date = baseline ? frappe.datetime.str_to_user(baseline.creation.split(' ')[0]) : '';

	const distribution = statuses.map((s) => `
		<span style="flex: ${counts[s]}; background: ${color_of_status(s)}"
			title="${esc(label_of(s))}: ${counts[s]}"></span>`).join('');

	const legend = (legend_items, levels) => legend_items.map(([level, label]) => `
		<span class="ja-legend-item" style="--c: ${levels[level].color}"><span class="ja-dot"></span>${esc(label)}</span>`).join('');

	const rows = applications.map((d, i) => {
		const status = status_of(d);
		const color = color_of_status(status);
		const is_current = d.name === frm.doc.name;

		// keep a status that isn't in the Select options anymore selectable
		const options = status_options.includes(d.custom_internal_status || '')
			? status_options
			: [...status_options, d.custom_internal_status];
		const select_options = options.map((o) => `
			<option value="${esc(o)}" ${o === (d.custom_internal_status || '') ? 'selected' : ''}>
				${o ? esc(__(o)) : esc(__('Not Set'))}
			</option>`).join('');

		const cv_link = d.resume_attachment
			? `<a class="ja-cv-version" href="${esc(d.resume_attachment)}" target="_blank" rel="noopener"
				title="${esc(__('Open CV'))}">${frappe.utils.icon('file', 'xs')}v${d.cv_version}</a>`
			: `<span class="ja-cv-version ja-cv-missing" title="${esc(__('No CV attached'))}">${frappe.utils.icon('file', 'xs')}v${d.cv_version}</span>`;

		return `
			<tr class="ja-row ${is_current ? 'ja-current' : ''}" data-name="${esc(d.name)}" data-status="${esc(status)}" style="--c: ${color}">
				<td class="ja-idx"><span>${applications.length - i}</span></td>
				<td class="ja-app">
					<div class="ja-title ${is_current ? '' : 'ja-open'}" title="${is_current ? '' : esc(__('Open in new tab'))}">
						${esc(d.custom_job_opening_title || d.job_title || __('Not set'))}
						${is_current ? '' : frappe.utils.icon('external-link', 'xs')}
					</div>
					<div class="ja-meta">
						<span class="ja-meta-date" title="${esc(d.name)}">
							${frappe.utils.icon('calendar', 'xs')}${frappe.datetime.str_to_user(d.creation.split(' ')[0])}
							<span class="ja-muted">· ${comment_when(d.creation)}</span>
						</span>
						${cv_link}
						${is_current ? `<span class="ja-tag">${__('This record')}</span>` : ''}
						<span class="ja-edited">${__('Edited')}</span>
					</div>
				</td>
				<td class="ja-nowrap">${get_cv_match_html(d.cv_match)}</td>
				<td class="ja-nowrap ja-job-cell">${get_job_match_html(d.job_match)}</td>
				<td class="ja-nowrap">
					<div class="ja-status-wrap" style="--c: ${color}">
						<span class="ja-dot"></span>
						<select class="ja-status-select" data-field="custom_internal_status">${select_options}</select>
					</div>
				</td>
				<td class="ja-notes-cell">
					<textarea class="ja-notes-input" data-field="custom_applicant_notes" rows="2"
						placeholder="${esc(__('Add notes...'))}">${esc(d.custom_applicant_notes || '')}</textarea>
				</td>
			</tr>`;
	}).join('');

	const cv_help = baseline
		? __('CV text compared with the First Application ({0}).', [baseline_date])
		: __('No extracted CV text found to compare.');
	const job_help = __('Share of the Job Opening\'s requirement keywords found in the CV (keyword indicator, not a full assessment).');

	return `
		<style>
			.ja-wrap { font-size: var(--text-sm); }
			.ja-hero { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-radius: 10px; color: #fff;
				background: linear-gradient(120deg, #4f46e5 0%, #7c3aed 45%, #db2777 100%); }
			.ja-avatar { width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center;
				justify-content: center; font-weight: 700; font-size: 14px; flex-shrink: 0;
				background: rgba(255,255,255,.22); border: 2px solid rgba(255,255,255,.5); }
			.ja-name { font-weight: 700; font-size: 15px; line-height: 1.2; }
			.ja-email { opacity: .85; font-size: 12px; }
			.ja-total { margin-left: auto; padding: 4px 12px; border-radius: 20px; font-size: 12px; white-space: nowrap;
				background: rgba(255,255,255,.2); }
			.ja-total b { font-size: 16px; margin-right: 3px; }
			.ja-bar { display: flex; height: 4px; border-radius: 4px; overflow: hidden; margin: 8px 0;
				background: var(--control-bg); gap: 2px; }
			.ja-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 6px; }
			.ja-chip { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; border-radius: 20px;
				font-size: 12px; font-weight: 500; cursor: pointer; transition: all .15s;
				color: var(--c); background: color-mix(in srgb, var(--c) 12%, transparent);
				border: 1px solid color-mix(in srgb, var(--c) 35%, transparent); }
			.ja-chip:hover { background: color-mix(in srgb, var(--c) 22%, transparent); }
			.ja-chip.active { color: #fff; background: var(--c); border-color: var(--c); }
			.ja-chip-count { min-width: 18px; padding: 0 5px; border-radius: 10px; font-size: 11px; font-weight: 700;
				text-align: center; background: color-mix(in srgb, var(--c) 18%, transparent); }
			.ja-chip.active .ja-chip-count { background: rgba(255,255,255,.28); }
			.ja-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--c); flex-shrink: 0; }
			.ja-chip.active .ja-dot { background: #fff; }
			.ja-showing { margin-left: auto; font-size: 12px; color: var(--text-muted); }
			.ja-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin-bottom: 8px;
				font-size: 11px; color: var(--text-muted); }
			.ja-legend b { color: var(--text-color); font-weight: 600; }
			.ja-legend-sep { width: 1px; height: 14px; margin: 0 4px; background: var(--border-color); }
			.ja-legend-item { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 20px;
				color: var(--text-color); background: color-mix(in srgb, var(--c) 12%, transparent); }
			.ja-table-wrap { max-height: calc(100vh - 320px); min-height: 160px; overflow: auto;
				border: 1px solid var(--border-color); border-radius: 10px; }
			.ja-table { width: 100%; margin: 0; border-collapse: collapse; }
			.ja-table th { position: sticky; top: 0; z-index: 1; background: var(--subtle-fg); color: var(--text-muted);
				font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em;
				padding: 7px 10px; border-bottom: 1px solid var(--border-color); white-space: nowrap; text-align: left; }
			.ja-th-info { margin-left: 3px; cursor: help; opacity: .7; text-transform: none; }
			.ja-table td { padding: 7px 10px; border-bottom: 1px solid var(--border-color); vertical-align: middle; }
			.ja-table tr:last-child td { border-bottom: none; }
			.ja-row { transition: background .15s; box-shadow: inset 3px 0 0 var(--c); }
			.ja-row:hover { background: color-mix(in srgb, var(--c) 5%, transparent); }
			.ja-current { background: color-mix(in srgb, var(--primary-color) 8%, transparent); }
			.ja-dirty, .ja-dirty:hover { background: color-mix(in srgb, #f59e0b 12%, transparent); }
			.ja-edited { display: none; padding: 0 7px; border-radius: 10px; font-size: 10.5px;
				font-weight: 600; color: #fff; background: #f59e0b; }
			.ja-dirty .ja-edited { display: inline-block; }
			.ja-idx { width: 1%; }
			.ja-idx span { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px;
				border-radius: 50%; font-size: 11px; font-weight: 700; color: var(--c);
				background: color-mix(in srgb, var(--c) 14%, transparent); }
			.ja-app { width: 18%; min-width: 150px; max-width: 210px; }
			.ja-title { display: inline; font-weight: 600; font-size: 12.5px; word-break: break-word;
				line-height: 1.3; color: var(--heading-color); }
			.ja-open { cursor: pointer; }
			.ja-open:hover { color: var(--primary-color); text-decoration: underline; }
			.ja-open svg { opacity: .55; margin-left: 3px; vertical-align: -1px; }
			.ja-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 3px;
				font-size: 11.5px; color: var(--text-color); }
			.ja-meta-date { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
			.ja-muted { color: var(--text-muted); }
			.ja-tag { padding: 0 7px; border-radius: 10px; font-size: 10.5px; font-weight: 600;
				color: #fff; background: linear-gradient(90deg, #4f46e5, #db2777); }
			.ja-cv-version { display: inline-flex; align-items: center; gap: 3px; padding: 0 6px; border-radius: 6px;
				font-weight: 600; font-size: 11px; line-height: 18px; color: var(--text-color); background: var(--control-bg);
				border: 1px solid var(--border-color); text-decoration: none !important; }
			a.ja-cv-version:hover { border-color: var(--primary-color); color: var(--primary-color); }
			.ja-cv-missing { opacity: .5; }
			.ja-nowrap { width: 1%; white-space: nowrap; }
			.ja-pill { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px 2px 3px; border-radius: 20px;
				font-size: 12px; color: var(--text-color); background: color-mix(in srgb, var(--c) 13%, transparent);
				border: 1px solid color-mix(in srgb, var(--c) 30%, transparent); }
			.ja-pill b { color: var(--c); font-size: 12.5px; }
			.ja-pill-icon { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px;
				flex-shrink: 0; border-radius: 50%; background: var(--c); color: #fff; font-weight: 700; font-size: 11px; }
			.ja-pill-icon svg { stroke: #fff; width: 11px; height: 11px; }
			.ja-pill-sub { margin-top: 2px; padding-left: 4px; font-size: 11px; color: var(--text-muted); }
			.ja-kw-toggle { font-weight: 600; color: var(--primary-color); cursor: pointer; }
			.ja-kw { display: none; margin-top: 4px; max-width: 250px; white-space: normal; }
			.ja-kw.open { display: block; }
			.ja-kw-group { margin-bottom: 4px; line-height: 1.8; }
			.ja-kw-group b { display: block; font-size: 10.5px; color: var(--text-muted); line-height: 1.4; }
			.ja-kw-tag { display: inline-block; margin: 0 3px 0 0; padding: 0 6px; border-radius: 10px; font-size: 10.5px;
				line-height: 17px; font-weight: 500; }
			.ja-kw-tag.found { color: #15803d; background: color-mix(in srgb, #22c55e 16%, transparent); }
			.ja-kw-tag.missing { color: #b91c1c; background: color-mix(in srgb, #ef4444 14%, transparent); }
			.ja-status-wrap { display: inline-flex; align-items: center; gap: 4px; padding: 0 2px 0 8px;
				border-radius: 20px; color: var(--c); background: color-mix(in srgb, var(--c) 14%, transparent);
				border: 1px solid color-mix(in srgb, var(--c) 30%, transparent); }
			.ja-status-select { border: none; background: transparent; color: inherit; font-weight: 600;
				font-size: 12px; padding: 2px 0; cursor: pointer; outline: none; }
			.ja-status-select option { color: var(--text-color); background: var(--modal-bg, var(--card-bg)); }
			.ja-notes-cell { width: 40%; min-width: 300px; }
			.ja-notes-input { display: block; width: 100%; min-height: 46px; max-height: 180px; resize: vertical;
				padding: 5px 9px; font-size: 12.5px !important; border-radius: 6px; border: 1px solid transparent; background: var(--control-bg);
				color: var(--text-color); font-size: 12px; line-height: 1.4; transition: border-color .15s; }
			.ja-notes-input:focus { outline: none; border-color: var(--primary-color);
				box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color) 20%, transparent); }
			.ja-hint { margin-top: 6px; font-size: 11px; color: var(--text-muted); }
		</style>
		<div class="ja-wrap">
			<div class="ja-hero">
				<div class="ja-avatar">${esc(frappe.get_abbr(frm.doc.applicant_name || frm.doc.email_id))}</div>
				<div>
					<div class="ja-name">${esc(frm.doc.applicant_name || '')}</div>
					<div class="ja-email">${esc(frm.doc.email_id)}</div>
				</div>
				<div class="ja-total"><b>${applications.length}</b>${applications.length === 1 ? __('Application') : __('Applications')}</div>
			</div>
			<div class="ja-bar">${distribution}</div>
			<div class="ja-toolbar">
				${chip('all', applications.length)}
				${statuses.map((s) => chip(s, counts[s])).join('')}
				<span class="ja-showing"></span>
			</div>
			<div class="ja-legend">
				<b>${__('CV Match')}:</b>${legend(CV_MATCH_LEGEND, CV_MATCH_LEVELS)}
				<span class="ja-legend-sep"></span>
				<b>${__('Job Match')}:</b>${legend(JOB_MATCH_LEGEND, JOB_MATCH_LEVELS)}
			</div>
			<div class="ja-table-wrap">
				<table class="ja-table">
					<thead>
						<tr>
							<th>#</th>
							<th>${__('Application')}</th>
							<th>${__('CV Match')}<span class="ja-th-info" title="${esc(cv_help)}">ⓘ</span></th>
							<th>${__('Job Match')}<span class="ja-th-info" title="${esc(job_help)}">ⓘ</span></th>
							<th>${__('Internal Status')}</th>
							<th>${__('Notes')}</th>
						</tr>
					</thead>
					<tbody>${rows}</tbody>
				</table>
			</div>
			<div class="ja-hint">${esc(cv_help)} ${esc(__('Job Match = CV vs Job Opening requirement keywords.'))}
				${__('Edit Status / Notes and click Save · click a job title to open it.')}</div>
		</div>`;
}
