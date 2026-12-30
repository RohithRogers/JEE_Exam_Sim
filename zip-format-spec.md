# Question Paper ZIP: Parsing Format (schema 1.0)

## 1. Archive layout
```
<paper_code>.zip
  questions.json      UTF-8, at the ZIP root
  images/*.png        all figures
```
Paths in the JSON are relative to the ZIP root and use `/`. Find files by the paths in the JSON; do not guess them from file names. Image names look like `q1.png`, `q6_A.png` (option figure) or `q9_2.png` (second figure).

## 2. Top level
| Key | Type | Meaning |
|---|---|---|
| `schema_version` | string | Reject versions you do not support (currently `"1.0"`) |
| `paper` | object | Paper details |
| `questions` | array | Ordered by `question_number` |
| `warnings` | array | Source or answer key problems to review (may be empty) |
| `answers` | array | One entry per question |

### paper
`code`, `title`, `language` (strings); `duration_minutes`, `max_marks`, `total_questions` (integers); `marking` (object with `correct`, `unattempted`, `wrong` integers). Any value not stated in the paper can be `null`.

### questions[]
| Key | Type | Meaning |
|---|---|---|
| `question_number` | integer | Unique, continuous from 1. Use it to join `answers` and `warnings` |
| `subject` | string | e.g. `Physics` |
| `section` | string | Roman numeral |
| `number_in_section` | integer | Number printed in the paper |
| `type` | string | `mcq`, `multi_mcq` or `numerical` |
| `question` | string | Text with LaTeX between `$...$` |
| `images` | string[] | Question figures, in display order (may be empty) |
| `options` | object[] | `key`, `text`, `image` (path or `null`). Empty for `numerical` |

An option can have empty `text` and only an image.

### warnings[]
`question_number` (integer), `message` (string). A question can have several. Show them to an editor, not to students.

### answers[]
`question_number` (integer), `answer` (string or `null`).

| Question type | Example | How to compare |
|---|---|---|
| `mcq` | `"B"` | Exact match with the option `key` |
| `multi_mcq` | `"A,C"` | Split on `,` and compare as sets |
| `numerical` | `"-1"` | Convert both values to numbers, then compare |
| no key | `null` | Do not score; flag for review |

## 3. Parsing steps
1. Open the ZIP and read `questions.json` as UTF-8.
2. Check `schema_version`.
3. Build a map from `question_number` to answer.
4. For each question, load `images` and every non-null option `image` from the ZIP.
5. Fail the import if an image or an answer entry is missing, a number is repeated, or the count differs from `total_questions`.
6. Render `$...$` with KaTeX or MathJax, after the JSON parser has decoded the backslashes. Escape other text before putting it in HTML.

Read files straight from the archive. If you extract them, reject absolute paths and paths containing `..`.

## 4. Reference parser (Python, standard library)
```python
import json, sys, zipfile

def load_paper(path):
    with zipfile.ZipFile(path) as z:
        data = json.loads(z.read("questions.json").decode("utf-8"))
        if data["schema_version"] != "1.0":
            raise ValueError("Unsupported schema version")
        names = set(z.namelist())
        answers = {a["question_number"]: a["answer"] for a in data["answers"]}
        numbers = [q["question_number"] for q in data["questions"]]
        total = data["paper"]["total_questions"]
        if len(set(numbers)) != len(numbers) or set(numbers) != set(answers):
            raise ValueError("Questions and answers do not match")
        if total is not None and total != len(numbers):
            raise ValueError("Question count mismatch")
        images = {}
        for q in data["questions"]:
            paths = q["images"] + [o["image"] for o in q["options"] if o["image"]]
            for p in paths:
                if p not in names:
                    raise ValueError(f"Missing image: {p}")
                images[p] = z.read(p)
            q["answer"] = answers[q["question_number"]]
    return data, images

if __name__ == "__main__":
    data, images = load_paper(sys.argv[1])
    print(len(data["questions"]), "questions,", len(images), "images")
```
