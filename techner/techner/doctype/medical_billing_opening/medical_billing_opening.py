# Copyright (c) 2026, Techner and contributors
# For license information, please see license.txt

import re

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import getdate, today

class MedicalBillingOpening(Document):
	@property
	def full_url(self):
		from techner.techner.custom.opening_url import get_opening_url

		return get_opening_url(self)

	def validate(self):
		self.set_route()
		if self.closing_date and self.posted_on and getdate(self.closing_date) < getdate(self.posted_on):
			frappe.throw(_("Closing Date cannot be before Posted On."))

	def set_route(self):
		route = slugify(self.route or self.opening_title)
		if not route:
			frappe.throw(_("Route is required."))
		# keep it unique: opening, opening-2, opening-3 ...
		base, count = route, 1
		while frappe.db.exists("Medical Billing Opening", {"route": route, "name": ["!=", self.name]}):
			count += 1
			route = f"{base}-{count}"
		self.route = route

	def is_accepting_applications(self) -> bool:
		return bool(
			self.published
			and self.status == "Open"
			and (not self.closing_date or getdate(self.closing_date) >= getdate(today()))
		)


def slugify(text: str | None) -> str:
	return re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")


