import frappe
from hrms.hr.doctype.job_opening.job_opening import JobOpening


class CustomJobOpening(JobOpening):
	@property
	def full_url(self):
		from techner.techner.custom.opening_url import get_opening_url

		return get_opening_url(self)

	def validate(self):
		self.set_route_from_name()
		super().validate()

	def set_route_from_name(self):
		"""Route from the Job Opening ID, e.g. jobs/techner/HR-OPN-2026-0187, instead of the job title
		(core only sets it when empty, from the title). A route typed by hand is kept."""
		title_route = f"jobs/{frappe.scrub(self.company)}/{frappe.scrub(self.job_title or '').replace('_', '-')}"
		if not self.route or self.route == title_route:
			self.route = f"jobs/{frappe.scrub(self.company)}/{self.name}"

	def validate_current_vacancies(self):
		# Designation is optional (and hidden) on Job Opening here; staffing plans are per designation,
		# so there is nothing to check against without one
		if not self.designation:
			return
		return super().validate_current_vacancies()
