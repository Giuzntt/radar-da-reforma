import React, { useEffect, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { useForm } from "react-hook-form";
import { Input } from "./ui/input";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs.jsx";

// Keep the server-rendered combobox and its no-bundle fallback. The island
// owns validation, so autocomplete lookups and an intentional search stay separate.
function SearchFormController({ form, input, feedback }) {
  const { register, setValue, clearErrors, handleSubmit } = useForm({
    defaultValues: { nome: input.value },
    shouldFocusError: false,
  });

  useEffect(() => {
    register("nome", {
      validate: (value) => value.length < 2
        ? "Digite pelo menos 2 caracteres para buscar."
        : value.length > 80 ? "Use até 80 caracteres." : true,
    });

    const paint = (message = "") => {
      feedback.textContent = message;
      feedback.hidden = !message;
      if (message) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    };
    const sync = () => {
      setValue("nome", input.value.trim());
      clearErrors("nome");
      paint();
    };
    const check = handleSubmit(
      ({ nome }) => {
        paint();
        form.dispatchEvent(new CustomEvent("radar:search-validated", { detail: { nome } }));
      },
      (errors) => {
        input.focus();
        paint(errors.nome?.message);
      },
    );
    const submit = (event) => {
      // Chips and suggestion selection can modify the DOM programmatically.
      setValue("nome", input.value.trim());
      void check(event);
    };
    input.addEventListener("input", sync);
    form.addEventListener("radar:search-sync", sync);
    form.addEventListener("submit", submit);
    form.dataset.rhf = "ready";
    form.noValidate = true;
    return () => {
      input.removeEventListener("input", sync);
      form.removeEventListener("radar:search-sync", sync);
      form.removeEventListener("submit", submit);
      delete form.dataset.rhf;
      form.noValidate = false;
    };
  }, [form, input, feedback, register, setValue, clearErrors, handleSubmit]);

  return null;
}

export function mountSearchForm() {
  const form = document.getElementById("busca");
  const input = document.getElementById("nome");
  const feedback = document.getElementById("buscaValidacao");
  const host = document.getElementById("radar-search-controller");
  if (!form || !input || !feedback || !host || host.dataset.mounted) return;
  host.dataset.mounted = "true";
  const inputHost = document.getElementById("radar-shadcn-input");
  if (inputHost) hydrateRoot(inputHost, (
    <Input variant="radar" id="nome" name="nome" className="search-input" aria-describedby="buscaValidacao"
      placeholder="Nome ou ticker, ex.: MXR" required maxLength={80} minLength={2} autoComplete="off"
      role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false"
      aria-controls="sugestoes" enterKeyHint="search" />
  ));
  createRoot(host).render(<SearchFormController {...{ form, input, feedback }} />);
}

const tabIcons = [
  <path d="M4 19h16M6 16V9m6 7V5m6 11v-4" />,
  <path d="M4 9h16l-8-5-8 5Zm1 11h14M7 11v6m5-6v6m5-6v6" />,
  <><rect x="6" y="3" width="12" height="18" rx="2" /><path d="M9 8h6m-6 4h1m4 0h1m-6 4h1m4 0h1" /></>,
  <path d="M8 4h8l3 3v13H5V4h3Zm1 7h6m-6 4h6" />,
];

function SectionTabs({ host, fallback, items }) {
  const [value, setValue] = useState(() => fallback.querySelector('[aria-selected="true"]')?.dataset.page || "fundos");
  useEffect(() => {
    for (const { id, panel } of items) {
      document.getElementById(panel)?.setAttribute("aria-labelledby", "shadcn-" + id);
    }
    const navigate = (event) => setValue(event.detail.page);
    host.addEventListener("radar:section-active", navigate);
    host.hidden = false;
    fallback.hidden = true;
    return () => {
      for (const { id, panel } of items) document.getElementById(panel)?.setAttribute("aria-labelledby", id);
      host.removeEventListener("radar:section-active", navigate);
      host.hidden = true;
      fallback.hidden = false;
    };
  }, [host, fallback, items]);

  return (
    <Tabs value={value} onValueChange={(page) => {
      setValue(page);
      host.dispatchEvent(new CustomEvent("radar:section", { detail: { page } }));
    }}>
      <TabsList aria-label="Áreas da consulta">
        {items.map(({ key, id, panel, label }, index) => (
          <TabsTrigger key={key} value={key} id={"shadcn-" + id} aria-controls={panel}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {key === "carteira" ? <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5h8v2m-13 5h18" /></> : tabIcons[index - (index > 1 ? 1 : 0)]}
            </svg>
            <span>{label}</span>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export function mountSectionTabs() {
  const host = document.getElementById("radar-tabs");
  const fallback = document.getElementById("radar-tabs-fallback");
  if (!host || !fallback || host.dataset.mounted) return;
  const items = [...fallback.querySelectorAll("[data-page]")].map((element) => ({
    key: element.dataset.page, id: element.id, panel: element.getAttribute("aria-controls"),
    label: element.textContent.trim(),
  }));
  host.dataset.mounted = "true";
  createRoot(host).render(<SectionTabs {...{ host, fallback, items }} />);
}
