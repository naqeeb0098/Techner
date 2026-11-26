// Copyright (c) 2026, Techner and contributors
// For license information, please see license.txt

frappe.ui.form.on("LMS Course Assignment", {
	setup(frm) {
		const enabled_users = () => ({ filters: { enabled: 1, user_type: "System User" } });
		frm.set_query("member", enabled_users);
		frm.set_query("member", "members", enabled_users);
	},

	refresh(frm) {
		const enrollments = [...(frm.doc.courses || []), ...(frm.doc.members || [])]
			.map((row) => row.lms_enrollment)
			.filter(Boolean);

		if (frm.doc.docstatus === 1 && enrollments.length) {
			frm.add_custom_button(__("View LMS Enrollments"), () => {
				frappe.route_options = { name: ["in", enrollments] };
				frappe.set_route("List", "LMS Enrollment");
			});
		}
	},

	// rows without their own Expiry Date take the one set above
	expiry_date(frm) {
		const table = frm.doc.assignment_type === "Employee" ? "courses" : "members";
		(frm.doc[table] || []).forEach((row) => {
			if (!row.expiry_date) frappe.model.set_value(row.doctype, row.name, "expiry_date", frm.doc.expiry_date);
		});
	},
});

frappe.ui.form.on("LMS Course Assignment Course", {
	courses_add(frm, cdt, cdn) {
		if (frm.doc.expiry_date) frappe.model.set_value(cdt, cdn, "expiry_date", frm.doc.expiry_date);
	},
});

frappe.ui.form.on("LMS Course Assignment Member", {
	members_add(frm, cdt, cdn) {
		if (frm.doc.expiry_date) frappe.model.set_value(cdt, cdn, "expiry_date", frm.doc.expiry_date);
	},
});
