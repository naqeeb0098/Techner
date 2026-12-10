# Copyright (c) 2026, Techner and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document


class MedicalBillingJobApplication(Document):
	def validate(self):
		self.email_address = (self.email_address or "").strip().lower()
		self.validate_duplicate_application()

	def validate_duplicate_application(self):
		# one open application per email and job title
		if not self.is_new():
			return
		existing = frappe.db.exists(
			"Medical Billing Job Application",
			{"email_address": self.email_address, "job_title": self.job_title, "status": ["!=", "Rejected"]},
		)
		if existing:
			frappe.throw(
				_("An application for {0} with this email address has already been submitted.").format(
					frappe.bold(self.job_title)
				)
			)
