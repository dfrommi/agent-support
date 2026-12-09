/**
 * Ask User Question Tool - Unified tool for asking single or multiple questions
 *
 * Single question: simple options list
 * Multiple questions: tab bar navigation between questions
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
    Editor,
    type EditorTheme,
    Text,
    visibleWidth,
    wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import { Type } from "typebox";

// Types
interface QuestionOption {
    value: string;
    label: string;
    description?: string;
    recommended?: boolean;
}

type RenderOption = QuestionOption & { isOther?: boolean; originalIndex?: number };

interface Question {
    id: string;
    label: string;
    prompt: string;
    options: QuestionOption[];
}

interface Answer {
    id: string;
    value: string;
    label: string;
    wasCustom: boolean;
    index?: number;
}

interface QuestionnaireResult {
    questions: Question[];
    answers: Answer[];
    cancelled: boolean;
}

// Schema
const QuestionOptionSchema = Type.Object({
    value: Type.String({ description: "The value returned when selected" }),
    label: Type.String({ description: "Display label for the option" }),
    description: Type.Optional(Type.String({ description: "Optional description shown below label" })),
    recommended: Type.Optional(Type.Boolean({ description: "Mark this option as the LLM's recommended choice" })),
});

const QuestionSchema = Type.Object({
    id: Type.String({ description: "Unique identifier for this question" }),
    label: Type.Optional(
        Type.String({
            description: "Short contextual label for tab bar, e.g. 'Scope', 'Priority' (defaults to Q1, Q2)",
        }),
    ),
    prompt: Type.String({ description: "The full question text to display" }),
    options: Type.Array(QuestionOptionSchema, { description: "Available options to choose from" }),
});

const QuestionnaireParams = Type.Object({
    questions: Type.Array(QuestionSchema, { description: "Questions to ask the user" }),
});

function errorResult(
    message: string,
    questions: Question[] = [],
): { content: { type: "text"; text: string }[]; details: QuestionnaireResult } {
    return {
        content: [{ type: "text", text: message }],
        details: { questions, answers: [], cancelled: true },
    };
}

export default function ask_user_question(pi: ExtensionAPI) {
    pi.registerTool({
        name: "ask_user_question",
        label: "Ask User Question",
        description:
            "Ask the user up to 4 structured questions with 2-4 predefined options. Each question also includes a free-text 'Type something.' option.",
        promptGuidelines: [
            "Use `ask_user_question` whenever presenting options or asking the user to make a choice — prefer it over prose.", // was: "Use ask_user_question for clarification instead of open-ended questions in prose."
            "Group up to 4 **independent** questions into one `ask_user_question` call. Never group questions where one question depends on the answer of another. Keep options meaningfully different.",
            "When you have a clear preference, mark **exactly one** option with `recommended: true` and place it first in the options array.",
            "Every `ask_user_question` question automatically includes a free-text 'Type something.' option — don't add your own free-text field."
        ],
        parameters: QuestionnaireParams,

        async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
            if (ctx.mode !== "tui") {
                return errorResult("Error: UI not available (running in non-interactive mode)");
            }
            if (params.questions.length === 0) {
                return errorResult("Error: No questions provided");
            }

            // Normalize questions with defaults
            const questions: Question[] = params.questions.map((q, i) => ({
                ...q,
                label: q.label || `Q${i + 1}`,
            }));

            const isMulti = questions.length > 1;

            // Validate recommended options
            for (const q of questions) {
                const recs = q.options.filter((o) => o.recommended);
                if (recs.length > 1) {
                    return errorResult("Error: At most one option can be marked as recommended", questions);
                }
            }
            const totalTabs = questions.length + 1; // questions + Submit

            let result: QuestionnaireResult;
            result = await ctx.ui.custom<QuestionnaireResult>((tui, theme, keybindings, done) => {
                // State
                let currentTab = 0;
                let optionIndex = 0;
                let inputMode = false;
                let inputQuestionId: string | null = null;
                let cachedLines: string[] | undefined;
                const answers = new Map<string, Answer>();
                const selectedIndices = new Map<string, number>();
                const customDrafts = new Map<string, string>();

                // Editor for "Type something" option
                const editorTheme: EditorTheme = {
                    borderColor: (s) => theme.fg("accent", s),
                    selectList: {
                        selectedPrefix: (t) => theme.fg("accent", t),
                        selectedText: (t) => theme.fg("accent", t),
                        description: (t) => theme.fg("muted", t),
                        scrollInfo: (t) => theme.fg("dim", t),
                        noMatch: (t) => theme.fg("warning", t),
                    },
                };
                const editor = new Editor(tui, editorTheme);
                editor.onChange = (text) => {
                    if (inputQuestionId) customDrafts.set(inputQuestionId, text);
                };

                // Helpers
                function refresh() {
                    cachedLines = undefined;
                    tui.requestRender();
                }

                function submit(cancelled: boolean) {
                    done({ questions, answers: Array.from(answers.values()), cancelled });
                }

                function currentQuestion(): Question | undefined {
                    return questions[currentTab];
                }

                function currentOptions(): RenderOption[] {
                    const q = currentQuestion();
                    if (!q) return [];
                    const opts: RenderOption[] = q.options.map((o, i) => ({ ...o, originalIndex: i + 1 }));
                    opts.push({ value: "__other__", label: "Type something.", isOther: true, originalIndex: opts.length + 1 });
                    return opts;
                }

                function allAnswered(): boolean {
                    return questions.every((q) => answers.has(q.id));
                }

                function setCurrentTab(tab: number) {
                    const previousQuestion = currentQuestion();
                    if (previousQuestion) selectedIndices.set(previousQuestion.id, optionIndex + 1);
                    currentTab = tab;
                    const q = currentQuestion();
                    const rememberedIndex = q ? selectedIndices.get(q.id) ?? answers.get(q.id)?.index : undefined;
                    optionIndex = rememberedIndex === undefined ? 0 : rememberedIndex - 1;
                }

                function advanceAfterAnswer() {
                    if (!isMulti) {
                        submit(false);
                        return;
                    }
                    setCurrentTab(currentTab < questions.length - 1 ? currentTab + 1 : questions.length);
                    refresh();
                }

                function saveAnswer(questionId: string, value: string, label: string, wasCustom: boolean, index: number) {
                    answers.set(questionId, { id: questionId, value, label, wasCustom, index });
                    selectedIndices.set(questionId, index);
                }

                // Editor submit callback
                editor.onSubmit = (value) => {
                    if (!inputQuestionId) return;
                    const questionId = inputQuestionId;
                    const trimmed = value.trim() || "(no response)";
                    const otherIndex = (questions.find((q) => q.id === questionId)?.options.length ?? 0) + 1;
                    customDrafts.set(questionId, value);
                    saveAnswer(questionId, trimmed, trimmed, true, otherIndex);
                    inputMode = false;
                    inputQuestionId = null;
                    advanceAfterAnswer();
                };

                function handleInput(data: string) {
                    // Input mode: route to editor
                    if (inputMode) {
                        if (keybindings.matches(data, "tui.select.cancel")) {
                            if (inputQuestionId) customDrafts.set(inputQuestionId, editor.getText());
                            inputMode = false;
                            inputQuestionId = null;
                            refresh();
                            return;
                        }
                        editor.handleInput(data);
                        refresh();
                        return;
                    }

                    const q = currentQuestion();
                    const opts = currentOptions();

                    // Tab navigation (multi-question only)
                    if (isMulti) {
                        if (keybindings.matches(data, "tui.input.tab") || keybindings.matches(data, "tui.editor.cursorRight")) {
                            setCurrentTab((currentTab + 1) % totalTabs);
                            refresh();
                            return;
                        }
                        if (keybindings.matches(data, "app.thinking.cycle") || keybindings.matches(data, "tui.editor.cursorLeft")) {
                            setCurrentTab((currentTab - 1 + totalTabs) % totalTabs);
                            refresh();
                            return;
                        }
                    }

                    // Submit tab
                    if (currentTab === questions.length) {
                        if (keybindings.matches(data, "tui.select.confirm") && allAnswered()) {
                            submit(false);
                        } else if (keybindings.matches(data, "tui.select.cancel")) {
                            submit(true);
                        }
                        return;
                    }

                    // Option navigation
                    if (keybindings.matches(data, "tui.select.up") || keybindings.matches(data, "tui.editor.cursorUp")) {
                        optionIndex = Math.max(0, optionIndex - 1);
                        refresh();
                        return;
                    }
                    if (keybindings.matches(data, "tui.select.down") || keybindings.matches(data, "tui.editor.cursorDown")) {
                        optionIndex = Math.min(opts.length - 1, optionIndex + 1);
                        refresh();
                        return;
                    }

                    // Select option
                    if (keybindings.matches(data, "tui.select.confirm") && q) {
                        const opt = opts[optionIndex];
                        if (opt.isOther) {
                            inputMode = true;
                            inputQuestionId = q.id;
                            editor.setText(customDrafts.get(q.id) ?? (answers.get(q.id)?.wasCustom ? answers.get(q.id)?.value : "") ?? "");
                            refresh();
                            return;
                        }
                        saveAnswer(q.id, opt.value, opt.label, false, opt.originalIndex ?? optionIndex + 1);
                        advanceAfterAnswer();
                        return;
                    }

                    // Cancel
                    if (keybindings.matches(data, "tui.select.cancel")) {
                        submit(true);
                    }
                }

                function render(width: number): string[] {
                    if (cachedLines) return cachedLines;

                    const lines: string[] = [];
                    const renderWidth = Math.max(1, width);
                    const q = currentQuestion();
                    const opts = currentOptions();

                    function addWrapped(text: string) {
                        lines.push(...wrapTextWithAnsi(text, renderWidth));
                    }

                    function addWrappedWithPrefix(prefix: string, text: string) {
                        const prefixWidth = visibleWidth(prefix);
                        if (prefixWidth >= renderWidth) {
                            addWrapped(prefix + text);
                            return;
                        }
                        const wrapped = wrapTextWithAnsi(text, renderWidth - prefixWidth);
                        const continuationPrefix = " ".repeat(prefixWidth);
                        for (let i = 0; i < wrapped.length; i++) {
                            lines.push(`${i === 0 ? prefix : continuationPrefix}${wrapped[i]}`);
                        }
                    }

                    lines.push(theme.fg("accent", "─".repeat(renderWidth)));

                    // Tab bar (multi-question only)
                    if (isMulti) {
                        const tabs: string[] = ["← "];
                        for (let i = 0; i < questions.length; i++) {
                            const isActive = i === currentTab;
                            const isAnswered = answers.has(questions[i].id);
                            const lbl = questions[i].label;
                            const box = isAnswered ? "■" : "□";
                            const color = isAnswered ? "success" : "muted";
                            const text = ` ${box} ${lbl} `;
                            const styled = isActive ? theme.bg("selectedBg", theme.fg("text", text)) : theme.fg(color, text);
                            tabs.push(`${styled} `);
                        }
                        const canSubmit = allAnswered();
                        const isSubmitTab = currentTab === questions.length;
                        const submitText = " ✓ Submit ";
                        const submitStyled = isSubmitTab
                            ? theme.bg("selectedBg", theme.fg("text", submitText))
                            : theme.fg(canSubmit ? "success" : "dim", submitText);
                        tabs.push(`${submitStyled} →`);
                        addWrappedWithPrefix(" ", tabs.join(""));
                        lines.push("");
                    }

                    // Helper to render options list
                    function renderOptions() {
                        for (let i = 0; i < opts.length; i++) {
                            const opt = opts[i];
                            const selected = i === optionIndex;
                            const isOther = opt.isOther === true;
                            const num = opt.originalIndex ?? i + 1;
                            const prefix = selected ? theme.fg("accent", "> ") : "  ";
                            const recSuffix = opt.recommended ? theme.fg("dim", " [recommended]") : "";
                            const label = `${num}. ${opt.label}${recSuffix}${isOther && inputMode ? " ✎" : ""}`;
                            const color = selected || (isOther && inputMode) ? "accent" : "text";

                            addWrappedWithPrefix(prefix, theme.fg(color, label));
                            if (opt.description) {
                                addWrappedWithPrefix("     ", theme.fg("muted", opt.description));
                            }
                        }
                    }

                    // Content
                    if (inputMode && q) {
                        addWrappedWithPrefix(" ", theme.fg("text", q.prompt));
                        lines.push("");
                        // Show options for reference
                        renderOptions();
                        lines.push("");
                        addWrappedWithPrefix(" ", theme.fg("muted", "Your answer:"));
                        for (const line of editor.render(Math.max(1, renderWidth - 2))) {
                            lines.push(` ${line}`);
                        }
                        lines.push("");
                        addWrappedWithPrefix(" ", theme.fg("dim", "Enter to submit • Esc to cancel"));
                    } else if (currentTab === questions.length) {
                        addWrappedWithPrefix(" ", theme.fg("accent", theme.bold("Ready to submit")));
                        lines.push("");
                        for (const question of questions) {
                            const answer = answers.get(question.id);
                            if (answer) {
                                const prefix = answer.wasCustom ? "(wrote) " : "";
                                const summary = `${theme.fg("muted", `${question.label}: `)}${theme.fg("text", prefix + answer.label)}`;
                                addWrappedWithPrefix(" ", summary);
                            }
                        }
                        lines.push("");
                        if (allAnswered()) {
                            addWrappedWithPrefix(" ", theme.fg("success", "Press Enter to submit"));
                        } else {
                            const missing = questions
                                .filter((q) => !answers.has(q.id))
                                .map((q) => q.label)
                                .join(", ");
                            addWrappedWithPrefix(" ", theme.fg("warning", `Unanswered: ${missing}`));
                        }
                    } else if (q) {
                        addWrappedWithPrefix(" ", theme.fg("text", q.prompt));
                        lines.push("");
                        renderOptions();
                    }

                    lines.push("");
                    if (!inputMode) {
                        const help = isMulti
                            ? "Tab/←→ navigate • ↑↓ select • Enter confirm • Esc cancel"
                            : "↑↓ navigate • Enter select • Esc cancel";
                        addWrappedWithPrefix(" ", theme.fg("dim", help));
                    }
                    lines.push(theme.fg("accent", "─".repeat(renderWidth)));

                    cachedLines = lines;
                    return lines;
                }

                return {
                    render,
                    invalidate: () => {
                        cachedLines = undefined;
                    },
                    handleInput,
                };
            }, {
                blocked: {
                    kind: "question",
                    message: "Waiting for user response",
                },
            });

            if (result.cancelled) {
                return {
                    content: [{ type: "text", text: "User cancelled" }],
                    details: result,
                };
            }

            const answerLines = result.answers.map((a) => {
                const qLabel = questions.find((q) => q.id === a.id)?.label || a.id;
                if (a.wasCustom) {
                    return `${qLabel}: user wrote: ${a.label}`;
                }
                return `${qLabel}: user selected: ${a.index}. ${a.label}`;
            });

            return {
                content: [{ type: "text", text: answerLines.join("\n") }],
                details: result,
            };
        },

        renderCall(args, theme, _context) {
            const qs = (args.questions as Question[]) || [];
            const count = qs.length;
            const labels = qs.map((q) => q.label || q.id).join(", ");
            let text = theme.fg("toolTitle", theme.bold("ask_user_question "));
            text += theme.fg("muted", `${count} question${count !== 1 ? "s" : ""}`);
            if (labels) {
                text += theme.fg("dim", ` (${labels})`);
            }
            return new Text(text, 0, 0);
        },

        renderResult(result, _options, theme, _context) {
            const details = result.details as QuestionnaireResult | undefined;
            if (!details) {
                const text = result.content[0];
                return new Text(text?.type === "text" ? text.text : "", 0, 0);
            }
            if (details.cancelled) {
                return new Text(theme.fg("warning", "Cancelled"), 0, 0);
            }
            const lines = details.answers.map((a) => {
                if (a.wasCustom) {
                    return `${theme.fg("success", "✓ ")}${theme.fg("accent", a.id)}: ${theme.fg("muted", "(wrote) ")}${a.label}`;
                }
                const display = a.index ? `${a.index}. ${a.label}` : a.label;
                return `${theme.fg("success", "✓ ")}${theme.fg("accent", a.id)}: ${display}`;
            });
            return new Text(lines.join("\n"), 0, 0);
        },
    });
}
