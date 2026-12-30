import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

test("generation needs a description and keeps the warning when saving to Kanban", async () => {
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
