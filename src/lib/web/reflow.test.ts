import { describe, expect, it } from "vitest";
import { paragraphStarts, type PrintedLine } from "./reflow.ts";

const line = (top: number, text: string): PrintedLine => ({ top, height: 10, text });
const full = "Our principal executive office is located at No. 8, Li-Hsin Road 6, Hsinchu, ";

describe("paragraphStarts", () => {
  it("joins the lines of a paragraph and starts a new one after a gap (TSMC)", () => {
    expect(paragraphStarts([line(69, full), line(81, full), line(93, "on our website."), line(117, full)])).toEqual([true, false, false, true]);
  });
  it("starts a new paragraph at a bullet or numbered line", () => {
    expect(paragraphStarts([line(10, full), line(22, "• Fairness"), line(34, "(b) Alignment")])).toEqual([true, true, true]);
  });
  it("starts one at the top of the next column", () => {
    expect(paragraphStarts([line(500, full), line(40, full)])).toEqual([true, true]);
  });
  it("starts one after a line that stops short, such as a heading", () => {
    expect(paragraphStarts([line(10, "Our Principal Office"), line(22, full), line(34, full)])).toEqual([true, true, false]);
  });
  it("joins short lines in a narrow table cell, and pieces of one row", () => {
    expect(paragraphStarts([line(3, "Total net"), line(15, "revenue"), line(15.5, "(1)")])).toEqual([true, false, false]);
  });
  it("handles no lines", () => {
    expect(paragraphStarts([])).toEqual([]);
  });
});
