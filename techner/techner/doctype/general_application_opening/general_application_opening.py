# Copyright (c) 2026, Naqeeb Khan and contributors
# For license information, please see license.txt

# import frappe
from frappe.model.document import Document


class GeneralApplicationOpening(Document):
	@property
	def full_url(self):
		from techner.techner.custom.opening_url import get_opening_url

		return get_opening_url(self)

	pass
