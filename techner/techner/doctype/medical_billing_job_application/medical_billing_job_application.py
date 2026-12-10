# Copyright (c) 2026, Techner and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document


class MedicalBillingJobApplication(Document):
	def validate(self):
		self.email_address = (self.email_address or "").strip().lower()
		self.set_opening_details()
		self.validate_resume()
		self.validate_duplicate_application()

	def validate_resume(self):
		url = (self.resume_attachment or "").split("?")[0].lower()
		if url and not url.endswith(".pdf"):
			frappe.throw(_("Only PDF files are allowed in Resume Attachment."))

	def set_opening_details(self):
		if not self.medical_billing_opening:
			return
		opening = frappe.get_doc("Medical Billing Opening", self.medical_billing_opening)
		# website applications are only taken for live openings; HR can still edit old applications
		if self.is_new() and not opening.is_accepting_applications():
			frappe.throw(_("Applications for {0} are closed.").format(frappe.bold(opening.opening_title)))
		self.job_title = opening.opening_title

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
