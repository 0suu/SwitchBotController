import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DynamicControls } from "../DynamicControls";
import { AnyDevice } from "../../../../../api/types";
import { findDeviceDefinition } from "../../../deviceDefinitions";

jest.mock("../../../useTranslation", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("DynamicControls", () => {
  const device = (deviceType: string): AnyDevice => ({
    deviceId: "test-device",
    deviceName: "Test Device",
    deviceType,
    enableCloudService: true,
    hubDeviceId: "test-hub",
  });

  it.each([
    ["RGBICWW Strip Light", "light", { brightness: 42, colorTemp: 3500, color: "#123456" }, ["42", "3500"]],
    ["RGBICWW Ceiling Light", "light", { brightness: 42, colorTemp: 3500 }, ["42", "3500", "80"]],
    ["Battery Circulator Fan 2 Pro", "fan", { fanSpeed: 76 }, ["76"]],
    ["Battery Circulator Fan 2 Pro", "fan", { fanSpeed: 150 }, ["50"]],
  ] as const)("restores compatible saved controls for %s", async (model, namespace, oldDraft, expected) => {
    (window.electronStore.get as jest.Mock).mockImplementation(async (key: string) =>
      key === `deviceControlDrafts.test-device.${namespace}` ? oldDraft : undefined
    );
    const sendCommand = jest.fn();
    await act(async () => {
      render(<DynamicControls device={device(model)} sendCommand={sendCommand} controlsDisabled={false} />);
    });
    expect(screen.getAllByRole("slider").map(input => (input as HTMLInputElement).value)).toEqual(expected);
    if ("color" in oldDraft) expect(screen.getByDisplayValue(oldDraft.color)).toBeInTheDocument();
    expect(sendCommand).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    (window.electronStore.get as jest.Mock).mockReset().mockResolvedValue(undefined);
    (window.electronStore.delete as jest.Mock).mockReset().mockResolvedValue({ success: true });
    (window.electronStore.set as jest.Mock).mockReset().mockResolvedValue({ success: true });
  });

  it("sends the original Smart Fan format without offering circulator commands", async () => {
    const sendCommand = jest.fn();
    await act(async () => {
      render(<DynamicControls device={device("Smart Fan")} sendCommand={sendCommand} controlsDisabled={false} />);
    });
    const input = screen.getByRole("textbox", { name: /Set fan status/ });
    const apply = screen.getByRole("button", { name: "Set fan status" });
    expect(screen.queryByText("Wind Mode")).toBeNull();
    for (const invalid of ["on,1,5,60", "off,2,4,121", "on,3,1,0"]) {
      fireEvent.change(input, { target: { value: invalid } });
      fireEvent.click(apply);
    }
    expect(sendCommand).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "on,2,4,120" } });
    fireEvent.click(apply);
    expect(sendCommand).toHaveBeenCalledWith("setAllStatus", "on,2,4,120", "command", false);
  });

  it("uses the fixed channel parameter for every Relay Switch 2PM command", async () => {
    expect(findDeviceDefinition("Relay Switch 2PM")?.commands).toHaveLength(8);
    const sendCommand = jest.fn();
    render(
      <DynamicControls
        device={device("Relay Switch 2PM")}
        sendCommand={sendCommand}
        controlsDisabled={false}
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const cases = [
      ["Turn On (ch1)", "turnOn", "1"],
      ["Turn On (ch2)", "turnOn", "2"],
      ["Turn Off (ch1)", "turnOff", "1"],
      ["Turn Off (ch2)", "turnOff", "2"],
      ["Toggle (ch1)", "toggle", "1"],
      ["Toggle (ch2)", "toggle", "2"],
    ];

    for (const [label, command, parameter] of cases) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(sendCommand).toHaveBeenLastCalledWith(command, parameter, "command", false);
    }
    expect(sendCommand).toHaveBeenCalledTimes(cases.length);
    expect(window.electronStore.get).toHaveBeenCalledWith(
      "deviceControlDrafts.test-device.dynamicControls"
    );
  });

  it("does not restore or persist Keypad credentials and validates before a confirmed send", async () => {
    const sendCommand = jest.fn();
    render(
      <DynamicControls
        device={device("Keypad")}
        sendCommand={sendCommand}
        controlsDisabled={false}
      />
    );
    await act(async () => { await Promise.resolve(); });

    const createButton = screen.getByRole("button", { name: "Create Key" });
    const input = screen.getByRole("textbox", { name: "Create Key" });
    expect(input).toHaveValue("");
    expect(window.electronStore.get).not.toHaveBeenCalled();
    expect(window.electronStore.delete).toHaveBeenCalledWith(
      "deviceControlDrafts.test-device.dynamicControls"
    );

    fireEvent.click(createButton);
    expect(sendCommand).not.toHaveBeenCalled();
    expect(screen.getByText("Enter a value before sending this command.")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "{invalid" } });
    fireEvent.click(createButton);
    expect(sendCommand).not.toHaveBeenCalled();
    expect(screen.getByText("Enter valid JSON before sending this command.")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "{}" } });
    fireEvent.click(createButton);
    expect(sendCommand).not.toHaveBeenCalled();
    expect(screen.getByText("Enter all required keypad details before sending.")).toBeInTheDocument();

    fireEvent.change(input, {
      target: { value: '{"name":"Guest","type":"permanent","password":"123"}' },
    });
    fireEvent.click(createButton);
    expect(sendCommand).not.toHaveBeenCalled();
    expect(screen.getByText("Enter a 6 to 12 digit keypad passcode.")).toBeInTheDocument();

    fireEvent.change(input, {
      target: { value: '{"name":"Guest","type":"timeLimit","password":"654321"}' },
    });
    fireEvent.click(createButton);
    expect(sendCommand).not.toHaveBeenCalled();
    expect(screen.getByText("Enter valid 10 digit start and end times for this passcode.")).toBeInTheDocument();

    fireEvent.change(input, {
      target: { value: '{"name":"Guest","type":"permanent","password":"654321"}' },
    });
    fireEvent.click(createButton);

    expect(sendCommand).toHaveBeenCalledWith(
      "createKey",
      { name: "Guest", type: "permanent", password: "654321" },
      "command",
      true
    );

    fireEvent.change(input, {
      target: {
        value: '{"name":"Temporary","type":"timeLimit","password":"654321","startTime":1900000000,"endTime":1900000060}',
      },
    });
    fireEvent.click(createButton);
    expect(sendCommand).toHaveBeenCalledWith(
      "createKey",
      {
        name: "Temporary",
        type: "timeLimit",
        password: "654321",
        startTime: 1900000000,
        endTime: 1900000060,
      },
      "command",
      true
    );

    const deleteInput = screen.getByRole("textbox", { name: "Delete Key" });
    const deleteButton = screen.getByRole("button", { name: "Delete Key" });
    fireEvent.click(deleteButton);
    expect(sendCommand).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Enter a value before sending this command.")).toBeInTheDocument();

    fireEvent.change(deleteInput, { target: { value: '{"id":"key-1"}' } });
    fireEvent.click(deleteButton);
    expect(sendCommand).toHaveBeenCalledWith("deleteKey", { id: "key-1" }, "command", true);
    expect(sendCommand).toHaveBeenCalledTimes(3);
    expect(window.electronStore.set).not.toHaveBeenCalled();
  });

  it("does not touch draft storage for a status-only sensor", () => {
    const { container } = render(
      <DynamicControls
        device={device("Water Detector")}
        sendCommand={jest.fn()}
        controlsDisabled={false}
      />
    );

    expect(container).toBeEmptyDOMElement();
    expect(window.electronStore.get).not.toHaveBeenCalled();
    expect(window.electronStore.set).not.toHaveBeenCalled();
    expect(window.electronStore.delete).not.toHaveBeenCalled();
  });

  it.each([
    ["Album photo-taking", "pictureTaking"],
    ["Random snapshot", "snapshots"],
    ["Talk feature", "talk"],
  ])("requires an explicit on/off setting for KATA %s and sends the documented string", async (label, command) => {
    const sendCommand = jest.fn();
    render(<DynamicControls device={device("Kata Friends")} sendCommand={sendCommand} controlsDisabled={false} />);
    await act(async () => { await Promise.resolve(); });
    const select = screen.getByRole("combobox", { name: label });
    expect(select).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(sendCommand).not.toHaveBeenCalled();
    expect(screen.getByText("Choose a valid option.")).toBeInTheDocument();

    fireEvent.mouseDown(select);
    fireEvent.click(await screen.findByRole("option", { name: "Enable" }));
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(sendCommand).toHaveBeenCalledWith(command, "on", "command", false);

    fireEvent.mouseDown(select);
    fireEvent.click(await screen.findByRole("option", { name: "Disable" }));
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(sendCommand).toHaveBeenLastCalledWith(command, "off", "command", false);
  });

  it("maps the saved KATA child-lock booleans to the API on/off strings", async () => {
    (window.electronStore.get as jest.Mock).mockResolvedValue({ childLock: true });
    const sendCommand = jest.fn();
    render(<DynamicControls device={device("Kata Friends")} sendCommand={sendCommand} controlsDisabled={false} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("combobox", { name: "Child Lock" })).toHaveTextContent("Enable");
    fireEvent.click(screen.getByRole("button", { name: "Child Lock" }));
    expect(sendCommand).toHaveBeenCalledWith("childLock", "on", "command", false);
  });

  it("does not save Daily Station text and sends custom page content as a string", async () => {
    const sendCommand = jest.fn();
    render(<DynamicControls device={device("WeatherStation")} sendCommand={sendCommand} controlsDisabled={false} />);
    await act(async () => { await Promise.resolve(); });
    const input = screen.getByRole("textbox", { name: "Set custom page" });
    fireEvent.click(screen.getByRole("button", { name: "Set custom page" }));
    expect(sendCommand).not.toHaveBeenCalled();
    expect(screen.getByText("Enter a value before sending this command.")).toBeInTheDocument();
    for (const text of ["one\ntwo", "A\u2028B", "A\u2029B", "あ".repeat(101)]) {
      fireEvent.change(input, { target: { value: text } });
      fireEvent.click(screen.getByRole("button", { name: "Set custom page" }));
      expect(sendCommand).not.toHaveBeenCalled();
    }
    fireEvent.change(input, { target: { value: "Tasks and reminders" } });
    fireEvent.click(screen.getByRole("button", { name: "Set custom page" }));
    expect(sendCommand).toHaveBeenCalledWith("customPage", "Tasks and reminders", "command", true);
    expect(window.electronStore.get).not.toHaveBeenCalled();
    expect(window.electronStore.set).not.toHaveBeenCalled();
  });

  it("sends a custom quote as text and resets it with the default API parameter", async () => {
    const sendCommand = jest.fn();
    render(<DynamicControls device={device("Weather Station")} sendCommand={sendCommand} controlsDisabled={false} />);
    await act(async () => { await Promise.resolve(); });
    fireEvent.change(screen.getByRole("textbox", { name: "Set today's quote" }), { target: { value: "Stay curious" } });
    fireEvent.click(screen.getByRole("button", { name: "Set today's quote" }));
    expect(sendCommand).toHaveBeenCalledWith("customQuote", "Stay curious", "command", true);
    fireEvent.click(screen.getByRole("button", { name: "Reset today's quote" }));
    expect(sendCommand).toHaveBeenLastCalledWith("cancelCustom", "default", "command", false);
    expect(window.electronStore.get).not.toHaveBeenCalled();
    expect(window.electronStore.set).not.toHaveBeenCalled();
  });

  it.each(["AI Art Frame", "AI Art Frame 2"])("rejects incomplete or conflicting %s image data", async type => {
    const sendCommand = jest.fn();
    render(<DynamicControls device={device(type)} sendCommand={sendCommand} controlsDisabled={false} />);
    await act(async () => { await Promise.resolve(); });
    for (const value of [null, 5, "image", [], {}, { imageUrl: "" }, { imageBase64: false },
      { imageBase64: "!" }, { imageUrl: "invalid" },
      { imageUrl: "ht\ntps://example.test/a" }, { imageUrl: "http://example.test/a\tb" },
      { imageUrl: "https://example.test/a\u0085b" }, { imageUrl: "https://example.test/a\u009fb" },
      { imageUrl: "https://example.test", imageBase64: "AA==" }]) {
      fireEvent.change(screen.getByRole("textbox", { name: "Upload Image" }), { target: { value: JSON.stringify(value) } });
      fireEvent.click(screen.getByRole("button", { name: "Upload Image" }));
    }
    expect(sendCommand).not.toHaveBeenCalled();
  });

  it.each(["AI Art Frame", "AI Art Frame 2"])("uses the official object parameter for %s uploads", async type => {
    const sendCommand = jest.fn();
    render(<DynamicControls device={device(type)} sendCommand={sendCommand} controlsDisabled={false} />);
    await act(async () => { await Promise.resolve(); });
    for (const data of [{ imageUrl: "https://example.test/picture.jpg" }, { imageUrl: "http://example.test/a%20b" },
      { imageBase64: "data:image/jpeg;base64,AA==" }]) {
      fireEvent.change(screen.getByRole("textbox", { name: "Upload Image" }), { target: { value: JSON.stringify(data) } });
      fireEvent.click(screen.getByRole("button", { name: "Upload Image" }));
      expect(sendCommand).toHaveBeenLastCalledWith("uploadImage", data, "command", false);
    }
  });
});
