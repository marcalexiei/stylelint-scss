import { isBoolean, isString } from "../../utils/validateTypes.js";
import namespace from "../../utils/namespace.js";
import ruleUrl from "../../utils/ruleUrl.js";
import stylelint from "stylelint";

const { utils } = stylelint;

const ruleName = namespace("no-duplicate-dollar-variables");

const messages = utils.ruleMessages(ruleName, {
  rejected: variable => `Unexpected duplicate dollar variable ${variable}`
});

const meta = {
  url: ruleUrl(ruleName)
};

/**
 * @typedef {object} VariableData
 * @property {number} defaultCount - how many times the variable was declared with `!default`
 * @property {boolean} isDeclared - whether the variable is already declared
 */

function rule(value, secondaryOptions) {
  return (root, result) => {
    const validOptions = utils.validateOptions(
      result,
      ruleName,
      {
        actual: value
      },
      {
        actual: secondaryOptions,
        possible: {
          ignoreInside: ["at-rule", "nested-at-rule"],
          ignoreInsideAtRules: [isString],
          ignoreDefaults: [isBoolean]
        },
        optional: true
      }
    );

    if (!validOptions) {
      return;
    }

    /** @type {WeakMap<import('postcss').Node, Record<string, VariableData>>} */
    const scopes = new WeakMap();

    /**
     * Iterates through the ancestors while checking each scope until the [variable] is found.
     * If not found, an object with empty values is returned.
     * @param {Array<import('postcss').Node>} ancestors - outermost first
     * @param {string} variable the variable name.
     * @returns {VariableData} The previously declared variable data or an object with empty values.
     */
    function getVariableData(ancestors, variable) {
      for (const node of ancestors) {
        const data = scopes.get(node)?.[variable];

        if (data) return data;
      }

      return {
        defaultCount: 0,
        isDeclared: false
      };
    }

    /**
     * Checks whether the given [variableData] is declared.
     * @param {VariableData} variableData
     * @param {boolean} isDefault if the variable contains the `!default` keyword.
     * @param {boolean | number} ignoreDefaults the ignore defaults options.
     * @returns true if declared.
     */
    function isDeclared(variableData, isDefault, ignoreDefaults) {
      if (isDefault) {
        if (typeof ignoreDefaults === "number") {
          return variableData.defaultCount >= ignoreDefaults;
        }

        if (ignoreDefaults) {
          return false;
        }
      }

      return variableData.isDeclared;
    }

    /**
     * Processes the variable data based on the given arguments.
     * @param {VariableData} variableData
     * @param {boolean} isDefault if the variable contains the `!default` keyword.
     * @param {boolean | number} ignoreDefaults the ignore defaults options.
     * @returns {VariableData} the updated `variableData`.
     */
    function processVariableData(variableData, isDefault, ignoreDefaults) {
      return {
        defaultCount: isDefault
          ? ++variableData.defaultCount
          : variableData.defaultCount,
        isDeclared:
          isDefault && ignoreDefaults !== false ? variableData.isDeclared : true
      };
    }

    const ignoreDefaults =
      secondaryOptions && secondaryOptions.ignoreDefaults !== undefined
        ? secondaryOptions.ignoreDefaults
        : 1;

    root.walkDecls(decl => {
      const isVar = decl.prop[0] === "$";
      const isInsideIgnoredAtRule =
        decl.parent.type === "atrule" &&
        secondaryOptions &&
        secondaryOptions.ignoreInside &&
        secondaryOptions.ignoreInside === "at-rule";
      const isInsideIgnoredNestedAtRule =
        decl.parent.type === "atrule" &&
        decl.parent.parent.type !== "root" &&
        secondaryOptions &&
        secondaryOptions.ignoreInside &&
        secondaryOptions.ignoreInside === "nested-at-rule";
      const isInsideIgnoredSpecifiedAtRule =
        decl.parent.type === "atrule" &&
        secondaryOptions &&
        secondaryOptions.ignoreInsideAtRules &&
        secondaryOptions.ignoreInsideAtRules.includes(decl.parent.name);

      if (
        !isVar ||
        isInsideIgnoredAtRule ||
        isInsideIgnoredNestedAtRule ||
        isInsideIgnoredSpecifiedAtRule
      ) {
        return;
      }

      const ancestors = [];
      let parent = decl.parent;

      while (parent !== null && parent !== undefined) {
        ancestors.unshift(parent);
        parent = parent.parent;
      }

      const isDefault = /!default/.test(decl.value);
      const variableData = getVariableData(ancestors, decl.prop);

      if (isDeclared(variableData, isDefault, ignoreDefaults)) {
        utils.report({
          message: messages.rejected(decl.prop),
          node: decl,
          result,
          ruleName,
          word: decl.prop
        });
      }

      const scope = scopes.get(decl.parent) ?? {};

      scope[decl.prop] = processVariableData(
        variableData,
        isDefault,
        ignoreDefaults
      );
      scopes.set(decl.parent, scope);
    });
  };
}

rule.ruleName = ruleName;
rule.messages = messages;
rule.meta = meta;

export default rule;
