// Copyright (c) 2026, Techner and contributors
// For license information, please see license.txt

frappe.ui.form.on("Medical Billing Job Application", {
	refresh(frm) {
		if (frm.doc.resume_attachment) {
			frm.add_custom_button(__("View Resume"), () => window.open(frm.doc.resume_attachment, "_blank"));
		}
	},
});
