import html
import math
import re
from collections import Counter

import frappe

def clean_unicode_text(text):
    """Remove invalid surrogate characters that MySQL utf8mb4 can't encode."""
    if not text:
        return text
    return re.sub(r'[\ud800-\udfff]', '', text)

def validate(doc, method=None):
    """Server-side: Ensure resume_attachment is a PDF file only."""
    if not doc.is_new():
        return

    if doc.get("resume_attachment"):
        url = doc.resume_attachment
        if not url.lower().endswith(".pdf"):
            frappe.throw(
                frappe._("Resume attachment must be a PDF file. Please upload a .pdf file."),
                title=frappe._("Invalid File Type")
            )

def accept_word_pdf_png(doc, method=None):
    """Server-side: Ensure resume_attachment is a PDF, Word, PNG or JPEG file only."""
    if not doc.is_new():
        return

    if doc.get("resume_attachment"):
        url = doc.resume_attachment.lower()
        allowed_extensions = (".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg")

        if not url.endswith(allowed_extensions):
            frappe.throw(
                frappe._("Resume attachment must be a PDF, Word, PNG or JPEG file. Please upload a valid file."),
                title=frappe._("Invalid File Type")
            )
            
def create_resume_text_field():
    if not frappe.db.get_value("Custom Field", {"dt": "Job Applicant", "fieldname": "custom_resume_extraction"}):
        frappe.get_doc({
            "doctype": "Custom Field",
            "dt": "Job Applicant",
            "fieldname": "custom_resume_extraction",
            "label": "Resume Extraction",
            "fieldtype": "Text",
            "hidden": 1
        }).insert(ignore_permissions=True)

def extract_resume_text(doc=None, method=None, doc_name=None, doctype=None):
    # Determine the actual Document object and Doctype
    if type(doc) == str: # Backward compatibility if still called the old way
        doc = frappe.get_doc("Job Applicant", doc)
    elif not doc and doc_name and doctype:
        doc = frappe.get_doc(doctype, doc_name)
    
    current_doctype = doc.doctype if doc else doctype

    if current_doctype == "Job Applicant" and not hasattr(frappe.local, "resume_extraction_enabled"):
        create_resume_text_field()
        frappe.local.resume_extraction_enabled = True

    files = frappe.get_all("File", filters={"attached_to_doctype": current_doctype, "attached_to_name": doc.name})
    
    extracted_text = ""
    for f in files:
        file_doc = frappe.get_doc("File", f.name)
        text = extract_text_from_file(file_doc)
        if text:
            extracted_text += " " + text

    target_fieldname = "custom_resume_extraction" if current_doctype == "Job Applicant" else "resume_extraction"
            
    if extracted_text and doc.get(target_fieldname) != extracted_text:
        doc.db_set(target_fieldname, extracted_text.strip()[:65000])

# doctypes whose attachments are extracted for Resume Search (field resume_extraction, or
# custom_resume_extraction on Job Applicant)
RESUME_SEARCH_DOCTYPES = [
    "Job Applicant",
    "Application Form",
    "General Applicant",
    "Utility Applicants",
    "Medical Billing Job Application",
]


def file_changed(doc, method=None):
    if doc.attached_to_doctype in RESUME_SEARCH_DOCTYPES and doc.attached_to_name:
        frappe.enqueue(
            "techner.techner.custom.job_applicant.extract_resume_text",
            doc_name=doc.attached_to_name,
            doctype=doc.attached_to_doctype,
            queue="short",
            timeout=300
        )

def extract_text_from_file(file_doc):
    try:
        import os
        file_path = file_doc.get_full_path()
        if not os.path.exists(file_path):
            return ""
            
        ext = file_doc.file_name.split(".")[-1].lower() if file_doc.file_name else ""
        text = ""
        
        if ext == "pdf":
            import pypdf
            reader = pypdf.PdfReader(file_path)
            for page in reader.pages:
                t = page.extract_text()
                if t: text += t + " "
                
        elif ext == "docx":
            import docx
            file_obj = docx.Document(file_path)
            for para in file_obj.paragraphs:
                text += para.text + " "
                
        elif ext in ["xlsx", "xls"]:
            import openpyxl
            wb = openpyxl.load_workbook(file_path, data_only=True)
            for sheet in wb.worksheets:
                for row in sheet.iter_rows(values_only=True):
                    row_texts = [str(cell) for cell in row if cell is not None]
                    if row_texts:
                        text += " ".join(row_texts) + " "
                        
        elif ext == "txt":
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                text = f.read()
        
        return clean_unicode_text(text) 
    except Exception as e:
        frappe.log_error(frappe.get_traceback(), f"Resume Extraction Error for {file_doc.name}")
        return ""
    
# def extract_text_from_file(file_doc):
#     try:
#         import os
#         file_path = file_doc.get_full_path()
#         if not os.path.exists(file_path):
#             return ""
            
#         ext = file_doc.file_name.split(".")[-1].lower() if file_doc.file_name else ""
#         text = ""
        
#         if ext == "pdf":
#             import pypdf
#             reader = pypdf.PdfReader(file_path)
#             for page in reader.pages:
#                 t = page.extract_text()
#                 if t: text += t + " "
                
#         elif ext == "docx":
#             import docx
#             file_obj = docx.Document(file_path)
#             for para in file_obj.paragraphs:
#                 text += para.text + " "
                
#         elif ext in ["xlsx", "xls"]:
#             import openpyxl
#             wb = openpyxl.load_workbook(file_path, data_only=True)
#             for sheet in wb.worksheets:
#                 for row in sheet.iter_rows(values_only=True):
#                     row_texts = [str(cell) for cell in row if cell is not None]
#                     if row_texts:
#                         text += " ".join(row_texts) + " "
                        
#         elif ext == "txt":
#             with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
#                 text = f.read()
        
#         return text
#     except Exception as e:
#         frappe.log_error(frappe.get_traceback(), f"Resume Extraction Error for {file_doc.name}")
#         return ""


@frappe.whitelist(allow_guest=True)
def bulk_extract_existing_attachments(doctype="Job Applicant"):
    """
    Sab existing Job Applicant records ki attachments extract karo
    jinki custom_resume_extraction field empty ho
    """
    records = frappe.get_all(
        doctype,
        filters={"custom_resume_extraction": ["in", ["", None]]},
        fields=["name"]
    )
    
    total = len(records)
    success = 0
    failed = 0
    
    for r in records:
        try:
            doc = frappe.get_doc(doctype, r.name)
            extract_resume_text(doc=doc)
            frappe.db.commit()
            success += 1
        except Exception as e:
            frappe.log_error(frappe.get_traceback(), f"Bulk Extraction Error: {r.name}")
            failed += 1
    
    return {
        "total": total,
        "success": success,
        "failed": failed
    }


@frappe.whitelist()
def extract_single_record(docname, doctype="Job Applicant"):
    """
    Single record ki attachments extract karo — force update bhi kare
    """
    doc = frappe.get_doc(doctype, docname)
    
    files = frappe.get_all(
        "File",
        filters={
            "attached_to_doctype": doctype,
            "attached_to_name": docname
        },
        fields=["name", "file_name"]
    )
    
    if not files:
        return {"status": "no_files", "message": "Koi attachment nahi mili"}
    
    extracted_text = ""
    extracted_files = []
    
    for f in files:
        file_doc = frappe.get_doc("File", f.name)
        text = extract_text_from_file(file_doc)
        if text:
            extracted_text += " " + text
            extracted_files.append(f.file_name)
    
    if extracted_text:
        doc.db_set("custom_resume_extraction", extracted_text.strip()[:65000])
        frappe.db.commit()
        return {
            "status": "success",
            "message": f"{len(extracted_files)} file(s) extract hui",
            "files": extracted_files
        }
    else:
        return {
            "status": "no_text",
            "message": "Files mili lekin text extract nahi hua"
        }

@frappe.whitelist()
def get_applications_by_email(email):
    """Saari Job Applicant entries jin mein ye email use hui hai (latest pehle)."""
    email = (email or "").strip()
    if not email:
        return []

    applications = frappe.get_list(
        "Job Applicant",
        filters={"email_id": email},
        fields=[
            "name",
            "applicant_name",
            "job_title",
            "custom_job_opening_title",
            "custom_internal_status",
            "custom_applicant_notes",
            "status",
            "creation",
            "resume_attachment",
            "custom_resume_extraction",
        ],
        order_by="creation desc",
        limit_page_length=0,
    )

    # purani entries mein custom_job_opening_title khali ho sakta hai, Job Opening se title le lo
    missing = {d.job_title for d in applications if d.job_title and not d.custom_job_opening_title}
    if missing:
        titles = dict(
            frappe.get_all(
                "Job Opening",
                filters={"name": ("in", list(missing))},
                fields=["name", "job_title"],
                as_list=True,
            )
        )
        for d in applications:
            if not d.custom_job_opening_title:
                d.custom_job_opening_title = titles.get(d.job_title)

    cv_texts = set_cv_match(applications)
    set_job_match(applications, cv_texts)
    return applications


CV_STOP_WORDS = set(
    "the and for with from that this have has are was were will your you our their they them his her "
    "its into over under about also such than then there these those which while what when where who "
    "whom been being had having can could should would may might must not but all any each other some "
    "more most very per via etc".split()
)


def get_cv_terms(text):
    return Counter(
        word
        for word in re.findall(r"[a-z][a-z0-9+#.]{2,}", (text or "").lower())
        if word not in CV_STOP_WORDS
    )


def get_cv_similarity(terms, base_terms):
    """Word-frequency cosine similarity (0-100) between two CV texts."""
    dot = sum(terms[word] * base_terms[word] for word in terms.keys() & base_terms.keys())
    norm = math.sqrt(sum(v * v for v in terms.values())) * math.sqrt(sum(v * v for v in base_terms.values()))
    return round(100 * dot / norm) if norm else None


def get_cv_match_level(percent):
    if percent >= 100:
        return "exact"
    if percent >= 90:
        return "high"
    if percent >= 80:
        return "good"
    if percent >= 70:
        return "partial"
    return "different"


def set_cv_match(applications):
    """Har application ki CV (custom_resume_extraction ka text) ko sabse pehli application ki CV text se compare karo.
    Resume text client ko nahi bheja jata, sirf `cv_match`, `cv_version` aur `cv_baseline`.
    Returns {application: CV text}, Job Match ke liye."""
    cv_texts = {}
    # kisi application ka text extract na hua ho to usi resume file wali doosri application ka extracted text le lo
    text_by_file = {}
    for d in applications:
        if d.custom_resume_extraction and d.resume_attachment:
            text_by_file.setdefault(d.resume_attachment, d.custom_resume_extraction)

    baseline = None
    base_terms = None
    # applications latest pehle hain, isliye purani se nayi ki taraf chalo
    for version, d in enumerate(reversed(applications), start=1):
        d.cv_version = version
        text = d.pop("custom_resume_extraction", None) or text_by_file.get(d.resume_attachment)
        cv_texts[d.name] = text

        if not text:
            d.cv_match = {"level": "none", "percent": None}
            continue

        if baseline is None:
            baseline = d
            base_terms = get_cv_terms(text)
            d.cv_match = {"level": "baseline", "percent": None}
            continue

        percent = get_cv_similarity(get_cv_terms(text), base_terms)
        d.cv_match = (
            {"level": get_cv_match_level(percent), "percent": percent}
            if percent is not None
            else {"level": "none", "percent": None}
        )

    for d in applications:
        d.cv_baseline = baseline.name if baseline else None

    return cv_texts


REQUIREMENT_STOP_WORDS = CV_STOP_WORDS | set(
    "join role team work working looking hiring opportunity offer we're ability able strong good great "
    "excellent including include within across based years year experience experienced skills skill "
    "knowledge understanding required requirements requirement preferred plus must-have nice-to-have "
    "responsibilities responsibility key new well use using help part high level hands-on proven solid "
    "deep minimum least ensure support related relevant field in of or to on at by as an is be we us it "
    "candidates candidate holders along".split()
)
REQUIREMENT_TOKEN = r"[A-Za-z0-9][A-Za-z0-9+#.\-/]*[A-Za-z0-9+#]|[A-Za-z0-9]"

# Job Opening description ke kaunse sections requirements hain aur kaunse nahi
REQUIREMENT_HEADINGS = re.compile(
    r"responsib|requirement|qualif|skill|education|certif|eligib|job description|role overview"
    r"|about the role|about job|duties|must|technical|tools|experience"
)
NON_REQUIREMENT_HEADINGS = re.compile(
    r"offer|you.ll get|benefit|compensation|location|employment type|working hours|salary|perks"
    r"|why join|how to apply"
)


def get_requirement_text(description):
    """Description se sirf requirement / responsibility wale hisse nikalo (What We Offer, Location wagera nahi)."""
    text = re.sub(r"(?i)</?(span|strong|b|i|em|u|a)(\s[^>]*)?>", "", description or "")
    text = re.sub(r"(?i)</(p|li|h[1-6]|div)>|<br\s*/?>", "\n", text)
    lines = [html.unescape(re.sub(r"<[^>]+>", " ", line)).strip() for line in text.split("\n")]

    keep, in_requirements = [], True
    for line in lines:
        if not line:
            continue
        low = line.lower()
        heading = low.split(":")[0] if ":" in low[:40] else (low if len(low) < 45 else "")
        if heading and NON_REQUIREMENT_HEADINGS.search(heading):
            # "Location: Remote" sirf ye line chhodo, "What We Offer:" poora section chhodo
            if low.rstrip(": ").strip() == heading.strip():
                in_requirements = False
            continue
        if heading and len(low) < 45 and REQUIREMENT_HEADINGS.search(heading):
            in_requirements = True
            continue
        if in_requirements:
            keep.append(line)
    return "\n".join(keep)


def get_requirement_terms(description):
    """Requirement hisson ke technical terms: bold phrases, acronyms / proper nouns (AutoCAD, RAN, Nokia, 5G).
    Returns {lowercase term: term as written in the Job Opening}."""
    requirement_text = get_requirement_text(description)
    terms = {}

    for line in requirement_text.split("\n"):
        for i, word in enumerate(re.findall(REQUIREMENT_TOKEN, line)):
            low = word.lower()
            if len(low) < 2 or low.isdigit() or low in REQUIREMENT_STOP_WORDS:
                continue
            # line ka pehla lafz capital hota hi hai, isliye wo technical nahi maana
            is_technical = (
                any(c.isdigit() for c in word) or (i > 0 and word[0].isupper()) or sum(c.isupper() for c in word) >= 2
            )
            if is_technical:
                terms[low] = word

    # bold kiye gaye chhote phrases bhi keywords hain; poore bold jumle nahi
    requirement_low = requirement_text.lower()
    bold_parts = (
        html.unescape(re.sub(r"<[^>]+>", " ", part))
        for part in re.findall(r"(?is)<(?:strong|b)[^>]*>(.*?)</(?:strong|b)>", description or "")
    )
    bold_text = " ".join(part for part in bold_parts if len(part.split()) <= 5)
    for word in re.findall(REQUIREMENT_TOKEN, bold_text):
        low = word.lower()
        if len(low) > 1 and not low.isdigit() and low not in REQUIREMENT_STOP_WORDS and low in requirement_low:
            terms.setdefault(low, word)

    return terms


def get_job_opening_terms():
    """{job opening: requirement keywords} aur har keyword ka weight (jo keyword har opening mein ho uska weight kam)."""
    openings = frappe.get_all("Job Opening", fields=["name", "description"])
    terms = {d.name: get_requirement_terms(d.description) for d in openings}
    document_frequency = Counter(term for opening_terms in terms.values() for term in opening_terms)
    weights = {
        term: math.log((len(openings) + 1) / (count + 0.5)) + 0.3
        for term, count in document_frequency.items()
    }
    return terms, weights


def get_job_match_level(percent):
    if percent >= 45:
        return "strong"
    if percent >= 30:
        return "good"
    if percent >= 20:
        return "partial"
    return "low"


def set_job_match(applications, cv_texts):
    """Har application ki CV ko usi Job Opening ki requirements (description ke keywords) se match karo:
    `job_match` (%, level, mile / missing keywords)."""
    opening_terms, weights = get_job_opening_terms()

    for d in applications:
        requirement_terms = opening_terms.get(d.job_title)
        text = cv_texts.get(d.name)
        if not requirement_terms:
            d.job_match = {"level": "no_opening"}
            continue
        if not text:
            d.job_match = {"level": "no_cv"}
            continue

        cv_terms = {word.lower() for word in re.findall(REQUIREMENT_TOKEN, text)}
        # sabse khaas (zyada weight wale) keywords pehle
        ranked = sorted(requirement_terms, key=lambda term: -weights[term])
        matched = [term for term in ranked if term in cv_terms]
        missing = [term for term in ranked if term not in cv_terms]

        total = sum(weights[term] for term in ranked)
        percent = round(100 * sum(weights[term] for term in matched) / total)
        d.job_match = {
            "level": get_job_match_level(percent),
            "percent": percent,
            "matched_count": len(matched),
            "total_count": len(ranked),
            "matched": [requirement_terms[term] for term in matched[:10]],
            "missing": [requirement_terms[term] for term in missing[:10]],
        }


@frappe.whitelist()
def update_applications(changes):
    """Popup se badle gaye Internal Status / Applicant Notes sirf unhi records par save karo."""
    changes = frappe.parse_json(changes) or []
    allowed_fields = ("custom_internal_status", "custom_applicant_notes")

    updated = []
    for row in changes:
        values = {k: v for k, v in row.items() if k in allowed_fields}
        if not row.get("name") or not values:
            continue

        doc = frappe.get_doc("Job Applicant", row["name"])
        doc.check_permission("write")
        doc.update(values)
        doc.save()
        updated.append(doc.name)

    return updated
