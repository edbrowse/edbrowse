# Each local check has its own process and temporary output files.
PROGRAM ?= ../src/edbrowse

checks = abort.html blob.html bytes.html \
	classlist.html collection.html compress.html custom.html \
	dataurl.html dialog.html dynamic-form.html equalnode.html events.html \
	fragment.html getelem.html intersection.html intl.html \
	matrix.html 	module.html \
	multiline-attribute.html mutation.html \
	nomodule.html \
	performance-observer.html queryselector.html \
	random.html range.html 	reporterror.html \
	script-adds-nodes.html scriptorder.html slot.html streams.html style.html \
	table.html timer.html unbalanced-attribute.html \
	window.html worker.html \
	xhr-response.html \
	table-render
ifeq ($(strip $(LOCAL)),)
# One job runs the network checks sequentially, even under make -j.
checks += network
endif
ifneq ($(strip $(TRACE)),)
checks += trace
endif

.PHONY: test $(checks)
test: $(checks)
	@echo ok

$(checks):
	./run-test "$(PROGRAM)" "$@"
