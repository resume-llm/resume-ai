import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import * as api from "../api/kanban";
import ResumePage from "./ResumePage";
import KanbanPage from "./KanbanPage";

jest.mock("axios", () => ({ post: jest.fn() }));
jest.mock("../api/kanban", () => ({
  getBoards: jest.fn(), getColumns: jest.fn(), getApplications: jest.fn(),
  aiNextSteps: jest.fn(), createApplication: jest.fn(), createResume: jest.fn(),
  listResumesForApplication: jest.fn(),
}));
jest.mock("react-markdown", () => ({ children }) => children);
jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn() }));

beforeEach(() => {
  api.getBoards.mockResolvedValue([{ id: 1 }]);
  api.getColumns.mockResolvedValue([{ id: 2, name: "Applied" }]);
  api.getApplications.mockResolvedValue([
    { id: 3, column_id: 2, title: "Engineer", description: "Build tools" },
  ]);
  api.listResumesForApplication.mockResolvedValue([]);
});

test("generation needs a description, warns about hidden text and saves to Kanban", async () => {
  axios.post.mockResolvedValue({ data: { markdown: "# Draft" } });
  api.createApplication.mockResolvedValue({ id: 3 });
  render(<ResumePage />);
  const generate = screen.getByRole("button", { name: "Generate Resume" });
  expect(generate.disabled).toBe(true);
  const jd = "Engineer\u200b";
  fireEvent.change(screen.getByPlaceholderText(/Paste the job description/), { target: { value: jd } });
  fireEvent.click(generate);
  expect(await screen.findByText(/zero-width/)).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: /Save to Kanban/ }));
  await waitFor(() => expect(api.createResume).toHaveBeenCalledWith(
    expect.objectContaining({ applicationId: 3, jobDescription: jd, markdown: "# Draft" })
  ));
});

test("a card shows suggested steps and its resume editor, then closes", async () => {
  api.aiNextSteps.mockResolvedValue({ steps: ["Prepare examples"] });
  render(<KanbanPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Details" }));
  fireEvent.click(screen.getByRole("button", { name: "AI: Next Steps" }));
  expect(await screen.findByText("Prepare examples")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Resume" }));
  expect(screen.getByDisplayValue("Build tools")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByText("Markdown")).toBeNull();
});

const openEditor = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Details" }));
  fireEvent.click(screen.getByRole("button", { name: "Resume" }));
};

test("opens the newest draft once and preserves edits across tabs", async () => {
  api.listResumesForApplication.mockResolvedValue([
    { markdown: "Latest", job_description: "Saved JD", created_at: "2026-06-16T12:00:00Z" },
    { markdown: "Older" },
  ]);
  render(<KanbanPage />);
  expect(api.listResumesForApplication).not.toHaveBeenCalled();
  await openEditor();
  const editor = await screen.findByDisplayValue("Latest");
  expect(screen.getByDisplayValue("Saved JD")).toBeTruthy();
  expect(screen.getByText(/Saved draft/)).toBeTruthy();
  fireEvent.change(editor, { target: { value: "My changes" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Details" }).pop());
  fireEvent.click(screen.getByRole("button", { name: "Resume" }));
  expect(screen.getByDisplayValue("My changes")).toBeTruthy();
  expect(api.listResumesForApplication).toHaveBeenCalledTimes(1);
  expect(api.listResumesForApplication).toHaveBeenCalledWith(3);
});

test("a late draft cannot replace new text", async () => {
  let finish;
  api.listResumesForApplication.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  render(<KanbanPage />);
  await openEditor();
  fireEvent.change(screen.getByDisplayValue("Build tools"), { target: { value: "New JD" } });
  await act(async () => finish([{ markdown: "Stale", job_description: "Old JD" }]));
  expect(screen.getByDisplayValue("New JD")).toBeTruthy();
  expect(screen.queryByDisplayValue("Stale")).toBeNull();
});

test("a previous card's late response cannot leak into a reopened editor", async () => {
  let finish;
  api.listResumesForApplication.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  api.listResumesForApplication.mockResolvedValue([{ markdown: "Current", job_description: null }]);
  render(<KanbanPage />);
  await openEditor();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await openEditor();
  await screen.findByDisplayValue("Current");
  await act(async () => finish([{ markdown: "Stale" }]));
  expect(screen.getByDisplayValue("Current")).toBeTruthy();
  expect(screen.getByDisplayValue("Build tools")).toBeTruthy();
});

test("a failed history request leaves the card description editable", async () => {
  api.listResumesForApplication.mockRejectedValue(new Error("offline"));
  render(<KanbanPage />);
  await openEditor();
  expect((await screen.findByRole("alert")).textContent).toMatch(/load saved drafts/);
  expect(screen.getByDisplayValue("Build tools").disabled).toBe(false);
});
