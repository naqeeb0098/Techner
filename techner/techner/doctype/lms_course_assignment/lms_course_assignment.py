# Copyright (c) 2026, Techner and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document

ALREADY_ENROLLED = "Already Enrolled"
TO_BE_CREATED = "To Be Created"
CREATED = "Created"


class LMSCourseAssignment(Document):
	def validate(self):
		self.clear_other_side()
		self.validate_duplicate_rows()
		self.set_title()
		self.set_enrollment_status()

	def on_submit(self):
		self.create_enrollments()

	def get_assignments(self):
		"""(row, member, course) for every row, whichever way the assignment is made."""
		if self.assignment_type == "Employee":
			return [(row, self.member, row.course) for row in self.courses]
		return [(row, row.member, self.course) for row in self.members]

	def clear_other_side(self):
		# only the fields / table of the chosen "Assign By" are kept
		if self.assignment_type == "Employee":
			self.course = self.course_title = None
			self.members = []
		else:
			self.member = self.member_name = None
			self.courses = []

	def validate_duplicate_rows(self):
		seen = {}
		for row, member, course in self.get_assignments():
			key = course if self.assignment_type == "Employee" else member
			if key in seen:
				frappe.throw(
					_("Row {0}: {1} is already added in row {2}").format(row.idx, frappe.bold(key), seen[key])
				)
			seen[key] = row.idx

	def set_title(self):
		if self.assignment_type == "Employee":
			self.title = _("{0} - {1} Course(s)").format(self.member_name or self.member, len(self.courses))
		else:
			self.title = _("{0} - {1} Employee(s)").format(self.course_title or self.course, len(self.members))

	def set_enrollment_status(self):
		# employees already enrolled in a course keep their enrollment, no new one is made for them
		for row, member, course in self.get_assignments():
			existing = frappe.db.get_value("LMS Enrollment", {"member": member, "course": course}, "name")
			row.lms_enrollment = existing
			row.enrollment_status = ALREADY_ENROLLED if existing else TO_BE_CREATED

	def create_enrollments(self):
		for row, member, course in self.get_assignments():
			if row.lms_enrollment:
				continue

			try:
				enrollment = frappe.get_doc(
					{
						"doctype": "LMS Enrollment",
						"course": course,
						"member": member,
						"custom_expired_on": row.expiry_date or self.expiry_date,
						# the enrollment form copies the course's training video when a course is picked
						"custom_course_video": frappe.db.get_value("LMS Course", course, "custom_videos"),
					}
				).insert()
			except frappe.ValidationError as e:
				# show which row failed instead of LMS's bare message
				frappe.clear_last_message()
				frappe.throw(_("Row {0} ({1} / {2}): {3}").format(row.idx, member, course, e))

			row.db_set({"lms_enrollment": enrollment.name, "enrollment_status": CREATED})
