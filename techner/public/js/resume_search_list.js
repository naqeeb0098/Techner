// Resume Search in the list view, like Job Applicant (Telecom) and Application Form (Maritime):
// up to three words that must all be in the text extracted from the attached resume
// (field resume_extraction, filled on save / upload).
["General Applicant", "Utility Applicants", "Medical Billing Job Application"].forEach((doctype) => {
	const settings = (frappe.listview_settings[doctype] = frappe.listview_settings[doctype] || {});
	if (settings.__resume_search) return;
	settings.__resume_search = true;

	const og_onload = settings.onload;
	settings.onload = function (listview) {
		if (og_onload) og_onload(listview);
		if (listview.page.wrapper.find(".resume-search-wrapper").length) return;

		const $search_wrapper = $(`
			<div class="resume-search-wrapper" style="display: inline-flex; gap: 8px; margin-right: 15px;">
				<input type="text" class="form-control input-sm" placeholder="${__("Resume Search")}" style="width: 140px;">
				<input type="text" class="form-control input-sm" placeholder="${__("Resume Search")}" style="width: 140px;">
				<input type="text" class="form-control input-sm" placeholder="${__("Resume Search")}" style="width: 140px;">
			</div>
		`);
		listview.page.wrapper.find(".page-actions").prepend($search_wrapper);

		const $search_inputs = $search_wrapper.find("input");
		$search_inputs.on("change", function () {
			const filter_list = listview.filter_area.filter_list;
			if (filter_list && filter_list.filters) {
				filter_list.filters
					.filter((f) => f.fieldname === "resume_extraction")
					.forEach((f) => f.remove());
			}

			const filters_to_add = [];
			$search_inputs.each(function () {
				const val = ($(this).val() || "").trim();
				if (val) filters_to_add.push([doctype, "resume_extraction", "like", `%${val}%`]);
			});

			if (filters_to_add.length) {
				listview.filter_area.add(filters_to_add);
			} else {
				listview.refresh();
			}
		});
	};
});
