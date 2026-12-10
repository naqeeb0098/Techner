// Copyright (c) 2026, Techner and contributors
// For license information, please see license.txt

frappe.ui.form.on("Medical Billing Opening", {
	refresh(frm) {
		if (frm.is_new() || !frm.doc.route) return;
		frm.add_custom_button(__("View on Website"), () =>
			window.open(`/medical-billing-opening-details?route=${encodeURIComponent(frm.doc.route)}`, "_blank")
		);
		frm.add_custom_button(__("Copy Apply Link"), () =>
			frappe.utils.copy_to_clipboard(
				`${window.location.origin}/medical-billing-job-application/new?medical_billing_opening=${encodeURIComponent(
					frm.doc.name
				)}`
			)
		);
	},
});
